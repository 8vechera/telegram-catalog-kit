import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, request, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { brotliDecompressSync, gunzipSync } from 'node:zlib';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { acceptsEncoding, contentTypeFor, pickEncoding, createImportHandler, parseRange, resolveInside } from './import-server';

let base: string;
let root: string;
let server: Server;
let port: number;

beforeAll(async () => {
  base = mkdtempSync(path.join(tmpdir(), 'foxcars-import-'));
  root = path.join(base, '_import');
  mkdirSync(path.join(root, 'photos', '1'), { recursive: true });
  mkdirSync(path.join(root, 'videos'), { recursive: true });
  writeFileSync(path.join(root, 'cars.json'), '{"ok":true}');
  // > 1 КБ — сжимается
  writeFileSync(path.join(root, 'big.json'), JSON.stringify({ cars: Array.from({ length: 200 }, (_, i) => ({ id: i })) }));
  writeFileSync(path.join(root, 'photos', '1', '01-400.webp'), Buffer.from('RIFFxxxxWEBP'));
  writeFileSync(path.join(root, 'videos', '1.mp4'), Buffer.from('0123456789'));
  writeFileSync(path.join(base, 'secret.env'), 'TOKEN=nope');

  const handle = createImportHandler(root);
  server = createServer((req, res) => {
    // имитируем connect: префикс /__import уже срезан
    req.url = (req.url ?? '/').replace(/^\/__import/, '') || '/';
    void handle(req, res);
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  port = (server.address() as AddressInfo).port;
});

afterAll(async () => {
  await new Promise<void>((r) => {
    server.close(() => {
      r();
    });
  });
  rmSync(base, { recursive: true, force: true });
});

interface Res {
  status: number;
  headers: Record<string, string | string[] | undefined>;
  body: string;
  raw: Buffer;
}

/** Сырой запрос без нормализации пути (как curl --path-as-is). */
function get(rawPath: string, headers: Record<string, string> = {}, method = 'GET'): Promise<Res> {
  return new Promise((resolve, reject) => {
    const req = request({ host: '127.0.0.1', port, path: rawPath, method, headers }, (res) => {
      const chunks: Buffer[] = [];
      res.on('data', (c: Buffer) => chunks.push(c));
      res.on('end', () => {
        const raw = Buffer.concat(chunks);
        resolve({ status: res.statusCode ?? 0, headers: res.headers, body: raw.toString('utf8'), raw });
      });
    });
    req.on('error', reject);
    req.end();
  });
}

describe('pure helpers', () => {
  it('contentTypeFor', () => {
    expect(contentTypeFor('a/cars.json')).toMatch(/^application\/json/);
    expect(contentTypeFor('x/01-400.WEBP')).toBe('image/webp');
    expect(contentTypeFor('v.mp4')).toBe('video/mp4');
    expect(contentTypeFor('noext')).toBe('application/octet-stream');
  });

  it('resolveInside blocks traversal', () => {
    const r = path.resolve('/srv/_import');
    expect(resolveInside(r, '/photos/1/01-400.webp')).toBe(path.join(r, 'photos', '1', '01-400.webp'));
    expect(resolveInside(r, '/../secret.env')).toBeNull();
    expect(resolveInside(r, '/%2e%2e/secret.env')).toBeNull();
    expect(resolveInside(r, '/photos/%2e%2e/%2e%2e/secret.env')).toBeNull();
    expect(resolveInside(r, '/..%5csecret.env')).toBeNull();
    expect(resolveInside(r, '/C:/Windows/win.ini')).toBeNull();
    expect(resolveInside(r, '/%00')).toBeNull();
    expect(resolveInside(r, '/%E0%A4%A')).toBeNull();
  });

  it('parseRange', () => {
    expect(parseRange(undefined, 10)).toBeNull();
    expect(parseRange('bytes=0-3', 10)).toEqual({ start: 0, end: 3 });
    expect(parseRange('bytes=5-', 10)).toEqual({ start: 5, end: 9 });
    expect(parseRange('bytes=-4', 10)).toEqual({ start: 6, end: 9 });
    expect(parseRange('bytes=0-999', 10)).toEqual({ start: 0, end: 9 });
    expect(parseRange('bytes=10-', 10)).toBe('invalid');
    expect(parseRange('bytes=5-2', 10)).toBe('invalid');
    expect(parseRange('items=0-1', 10)).toBe('invalid');
    expect(parseRange('bytes=0-1,3-4', 10)).toBe('invalid');
  });
});

describe('handler over HTTP', () => {
  it('serves json with content-type and no-cache (revalidate; preload-friendly)', async () => {
    const r = await get('/__import/cars.json');
    expect(r.status).toBe(200);
    expect(r.headers['content-type']).toMatch(/^application\/json/);
    expect(r.headers['cache-control']).toBe('no-cache');
    expect(JSON.parse(r.body)).toEqual({ ok: true });
  });

  it('serves webp', async () => {
    const r = await get('/__import/photos/1/01-400.webp');
    expect(r.status).toBe(200);
    expect(r.headers['content-type']).toBe('image/webp');
  });

  it('404 for missing file and for directories', async () => {
    expect((await get('/__import/nope.json')).status).toBe(404);
    expect((await get('/__import/photos')).status).toBe(404);
    expect((await get('/__import/')).status).toBe(404);
  });

  it('403 for traversal attempts', async () => {
    expect((await get('/__import/../secret.env')).status).toBe(403);
    expect((await get('/__import/%2e%2e/secret.env')).status).toBe(403);
    expect((await get('/__import/photos/%2e%2e%2f%2e%2e%2fsecret.env')).status).toBe(403);
    expect((await get('/__import/..%5csecret.env')).status).toBe(403);
  });

  it('405 for non-GET', async () => {
    expect((await get('/__import/cars.json', {}, 'POST')).status).toBe(405);
  });

  it('HEAD returns headers only', async () => {
    const r = await get('/__import/videos/1.mp4', {}, 'HEAD');
    expect(r.status).toBe(200);
    expect(r.headers['content-length']).toBe('10');
    expect(r.body).toBe('');
  });

  it('acceptsEncoding / pickEncoding', () => {
    expect(acceptsEncoding('gzip, deflate, br', 'gzip')).toBe(true);
    expect(acceptsEncoding('br;q=1.0, gzip;q=0.8', 'gzip')).toBe(true);
    expect(acceptsEncoding('gzip;q=0', 'gzip')).toBe(false);
    expect(acceptsEncoding('br', 'gzip')).toBe(false);
    expect(acceptsEncoding(undefined, 'gzip')).toBe(false);
    expect(pickEncoding('gzip, deflate, br, zstd')).toBe('br');
    expect(pickEncoding('gzip, br;q=0')).toBe('gzip');
    expect(pickEncoding('identity')).toBeNull();
  });

  it('brotli for large JSON when accepted (preferred over gzip)', async () => {
    const r = await get('/__import/big.json', { 'Accept-Encoding': 'gzip, deflate, br' });
    expect(r.status).toBe(200);
    expect(r.headers['content-encoding']).toBe('br');
    const parsed = JSON.parse(brotliDecompressSync(r.raw).toString('utf8')) as { cars: unknown[] };
    expect(parsed.cars).toHaveLength(200);
  });

  it('gzips large JSON when only gzip is accepted; small files and non-accepting clients get identity', async () => {
    const z = await get('/__import/big.json', { 'Accept-Encoding': 'gzip' });
    expect(z.status).toBe(200);
    expect(z.headers['content-encoding']).toBe('gzip');
    expect(z.headers['vary']).toBe('Accept-Encoding');
    expect(z.headers['content-length']).toBeUndefined();
    const parsed = JSON.parse(gunzipSync(z.raw).toString('utf8')) as { cars: unknown[] };
    expect(parsed.cars).toHaveLength(200);

    const plain = await get('/__import/big.json');
    expect(plain.headers['content-encoding']).toBeUndefined();
    expect((JSON.parse(plain.body) as { cars: unknown[] }).cars).toHaveLength(200);

    const small = await get('/__import/cars.json', { 'Accept-Encoding': 'gzip' });
    expect(small.headers['content-encoding']).toBeUndefined();

    const video = await get('/__import/videos/1.mp4', { 'Accept-Encoding': 'gzip' });
    expect(video.headers['content-encoding']).toBeUndefined();
  });

  it('video Range → 206 with Content-Range; bad range → 416', async () => {
    const r = await get('/__import/videos/1.mp4', { Range: 'bytes=2-5' });
    expect(r.status).toBe(206);
    expect(r.headers['content-type']).toBe('video/mp4');
    expect(r.headers['accept-ranges']).toBe('bytes');
    expect(r.headers['content-range']).toBe('bytes 2-5/10');
    expect(r.body).toBe('2345');
    const bad = await get('/__import/videos/1.mp4', { Range: 'bytes=50-60' });
    expect(bad.status).toBe(416);
    expect(bad.headers['content-range']).toBe('bytes */10');
  });
});
