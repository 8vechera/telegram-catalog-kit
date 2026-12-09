import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import {
  brandFromTitle,
  createImportHandler,
  isAllowedImportPath,
  readDevBrand,
  type ImportResponse,
} from './import-server';

describe('белый список /__import', () => {
  it('пускает выгрузку, фото и аватар', () => {
    expect(isAllowedImportPath('/listings.json')).toBe(true);
    expect(isAllowedImportPath('/photos/123/01-400.webp')).toBe(true);
    expect(isAllowedImportPath('/photos/123/12-1080.webp')).toBe(true);
    expect(isAllowedImportPath('/channel/avatar.jpg')).toBe(true);
  });

  it('остальное — нет (служебные файлы, выход за папку, кодировки)', () => {
    for (const p of [
      '/',
      '/lots.json',
      '/sources.json',
      '/channel/meta.json',
      '/posts/1.json',
      '/mockups/p0-mockups-v2.html',
      '/photos/123/01-800.webp',
      '/photos/../listings.json',
      '/photos/123/%2e%2e/01-400.webp',
      '/listings.json/..',
      '//etc/passwd',
      '/photos/123\\01-400.webp',
    ]) {
      expect(isAllowedImportPath(p), p).toBe(false);
    }
  });
});

describe('обработчик', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'tbilisi-import-'));
  mkdirSync(path.join(dir, 'photos', '123'), { recursive: true });
  mkdirSync(path.join(dir, 'channel'), { recursive: true });
  writeFileSync(path.join(dir, 'listings.json'), '{"schema_version":1}');
  writeFileSync(path.join(dir, 'photos', '123', '01-400.webp'), Buffer.from([1, 2, 3]));
  writeFileSync(path.join(dir, 'lots.json'), '{}');
  writeFileSync(path.join(dir, 'channel', 'meta.json'), JSON.stringify({ title: 'Квартиры | Demo Flats' }));
  afterAll(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  async function request(url: string, method = 'GET') {
    const headers: Record<string, string> = {};
    let body: unknown;
    const res = {
      statusCode: 0,
      setHeader(k: string, v: number | string | readonly string[]) {
        headers[k.toLowerCase()] = String(v);
        return this;
      },
      end: (b?: Buffer | string) => {
        body = b;
      },
    };
    await createImportHandler(dir)({ url, method }, res as ImportResponse);
    return { status: res.statusCode, headers, body };
  }

  it('отдаёт файлы из списка с правильным типом', async () => {
    const json = await request('/listings.json?t=1');
    expect(json.status).toBe(200);
    expect(json.headers['content-type']).toBe('application/json; charset=utf-8');
    expect(String(json.body)).toBe('{"schema_version":1}');
    const photo = await request('/photos/123/01-400.webp');
    expect(photo.status).toBe(200);
    expect(photo.headers['content-type']).toBe('image/webp');
  });

  it('не из списка или нет файла — 404; не GET — 405', async () => {
    expect((await request('/lots.json')).status).toBe(404);
    expect((await request('/photos/123/02-400.webp')).status).toBe(404);
    expect((await request('/listings.json', 'POST')).status).toBe(405);
    expect((await request('/listings.json', 'HEAD')).body).toBeUndefined();
  });

  it('название канала для шапки в dev', async () => {
    expect(brandFromTitle('Квартиры в городе | City Flats')).toBe('City Flats');
    expect(brandFromTitle('Просто название')).toBe('Просто название');
    expect(brandFromTitle(null)).toBeNull();
    expect(await readDevBrand(dir)).toEqual({ name: 'Demo Flats', avatar: null });
  });
});
