/**
 * DEV-ONLY: раздаёт apps/foxcars/_import/ по адресу /__import/* (`vite serve`, а также
 * `vite preview --mode localdata` — замеры Lighthouse на реальных данных).
 * - выход за папку (../, %2e%2e, абсолютные пути, \, симлинки наружу) → 403;
 * - нет файла / папка → 404; только GET и HEAD;
 * - правильный Content-Type; Range-запросы (видео в <video> перематывается) → 206 / 416;
 * - JSON/текст — brotli или gzip, если клиент принимает (cars.json 4,3 МБ → ~0,12 МБ: замер ближе к жизни).
 * В production-сборку не попадает: плагин с apply: 'serve', а папка вне public/.
 */
import { createReadStream, promises as fs } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import path from 'node:path';
import { createBrotliCompress, createGzip, constants as zlibConstants } from 'node:zlib';
import type { Connect, HtmlTagDescriptor, Plugin } from 'vite';

export const IMPORT_PREFIX = '/__import';

const MIME: Readonly<Record<string, string>> = {
  '.json': 'application/json; charset=utf-8',
  '.jsonl': 'application/x-ndjson; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.csv': 'text/csv; charset=utf-8',
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
};

export function contentTypeFor(file: string): string {
  return MIME[path.extname(file).toLowerCase()] ?? 'application/octet-stream';
}

/** Сжимаем только текст: картинки/видео уже сжаты. */
const COMPRESSIBLE_RE = /^(?:application\/(?:json|x-ndjson)|text\/|image\/svg)/;

export type ContentCoding = 'br' | 'gzip';

/** Принимает ли клиент кодировку (`Accept-Encoding: gzip, br` / без `br;q=0`). */
export function acceptsEncoding(header: string | string[] | undefined, coding: ContentCoding): boolean {
  const value = Array.isArray(header) ? header.join(',') : (header ?? '');
  return value.split(',').some((part) => {
    const [name = '', ...params] = part.trim().toLowerCase().split(';');
    if (name.trim() !== coding && name.trim() !== '*') return false;
    const q = params.map((p) => p.trim()).find((p) => p.startsWith('q='));
    return q === undefined || Number(q.slice(2)) > 0;
  });
}

/** Лучшая кодировка для ответа: brotli (cars.json 4,3 МБ → ~0,12 МБ), иначе gzip (~0,2 МБ), иначе null. */
export function pickEncoding(header: string | string[] | undefined): ContentCoding | null {
  if (acceptsEncoding(header, 'br')) return 'br';
  if (acceptsEncoding(header, 'gzip')) return 'gzip';
  return null;
}

function isInside(root: string, target: string): boolean {
  const rel = path.relative(root, target);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

/** Безопасно сопоставить URL-путь файлу внутри root. null — попытка выйти за папку. */
export function resolveInside(root: string, urlPath: string): string | null {
  let decoded: string;
  try {
    decoded = decodeURIComponent(urlPath);
  } catch {
    return null;
  }
  // \0 и обратный слэш в путях _import не встречаются — сразу отказ (на Windows «\» — разделитель)
  if (decoded.includes('\0') || decoded.includes('\\')) return null;
  const relative = decoded.replace(/^\/+/, '');
  if (path.isAbsolute(relative) || /^[a-zA-Z]:/.test(relative)) return null;
  const target = path.resolve(root, relative);
  return isInside(root, target) ? target : null;
}

export interface ByteRange {
  start: number;
  end: number;
}

/** Разбор одного диапазона `bytes=a-b` / `bytes=a-` / `bytes=-n`. 'invalid' → 416. null → весь файл. */
export function parseRange(header: string | undefined, size: number): ByteRange | 'invalid' | null {
  if (!header) return null;
  const m = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!m) return 'invalid';
  const [, a = '', b = ''] = m;
  if (a === '' && b === '') return 'invalid';
  let start: number;
  let end: number;
  if (a === '') {
    const suffix = Number(b);
    if (suffix === 0) return 'invalid';
    start = Math.max(0, size - suffix);
    end = size - 1;
  } else {
    start = Number(a);
    end = b === '' ? size - 1 : Math.min(Number(b), size - 1);
  }
  if (start > end || start >= size) return 'invalid';
  return { start, end };
}

function send(res: ServerResponse, status: number, message?: string): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(message ?? String(status));
}

/** Обработчик запросов (req.url уже без префикса /__import). */
export function createImportHandler(rootDir: string) {
  const root = path.resolve(rootDir);

  return async function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.setHeader('Allow', 'GET, HEAD');
      send(res, 405, 'Method Not Allowed');
      return;
    }
    const urlPath = (req.url ?? '/').split(/[?#]/)[0] ?? '/';
    const target = resolveInside(root, urlPath);
    if (!target) {
      send(res, 403, 'Forbidden');
      return;
    }

    let stat;
    let real: string;
    try {
      real = await fs.realpath(target);
      stat = await fs.stat(real);
    } catch {
      send(res, 404, 'Not Found');
      return;
    }
    // симлинк внутри _import, указывающий наружу
    let realRoot = root;
    try {
      realRoot = await fs.realpath(root);
    } catch {
      /* корня нет — тогда и файла бы не нашлось */
    }
    if (!isInside(realRoot, real)) {
      send(res, 403, 'Forbidden');
      return;
    }
    if (!stat.isFile()) {
      send(res, 404, 'Not Found');
      return;
    }

    const size = stat.size;
    const type = contentTypeFor(real);
    res.setHeader('Content-Type', type);
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    // no-cache (не no-store): браузер может взять ответ <link rel="preload"> и всё равно не держит старьё
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Last-Modified', stat.mtime.toUTCString());
    const compressible = COMPRESSIBLE_RE.test(type);
    if (compressible) res.setHeader('Vary', 'Accept-Encoding');

    const range = parseRange(req.headers.range, size);
    if (range === 'invalid') {
      res.setHeader('Content-Range', `bytes */${String(size)}`);
      send(res, 416, 'Range Not Satisfiable');
      return;
    }
    // сжатие — только целый файл (Range отдаём как есть: смещения — в несжатых байтах)
    const coding = !range && compressible && size > 1024 ? pickEncoding(req.headers['accept-encoding']) : null;
    if (coding) {
      res.statusCode = 200;
      res.setHeader('Content-Encoding', coding);
      if (req.method === 'HEAD') {
        res.end();
        return;
      }
      await pipeFile(real, res, { start: 0, end: size - 1 }, coding);
      return;
    }

    const start = range?.start ?? 0;
    const end = range?.end ?? size - 1;
    res.statusCode = range ? 206 : 200;
    if (range) res.setHeader('Content-Range', `bytes ${String(start)}-${String(end)}/${String(size)}`);
    res.setHeader('Content-Length', String(size === 0 ? 0 : end - start + 1));

    if (req.method === 'HEAD' || size === 0) {
      res.end();
      return;
    }
    await pipeFile(real, res, { start, end }, null);
  };
}

function createEncoder(coding: ContentCoding, size: number) {
  if (coding === 'gzip') return createGzip();
  // q9: почти как максимальное сжатие, но за ~50 мс на 4 МБ (q11 — секунды)
  return createBrotliCompress({
    params: { [zlibConstants.BROTLI_PARAM_QUALITY]: 9, [zlibConstants.BROTLI_PARAM_SIZE_HINT]: size },
  });
}

/** Отдать кусок файла (опционально сжатым); ошибки чтения → 500 или обрыв соединения. */
function pipeFile(
  file: string,
  res: ServerResponse,
  { start, end }: ByteRange,
  coding: ContentCoding | null,
): Promise<void> {
  return new Promise<void>((resolve) => {
    const stream = createReadStream(file, { start, end });
    const fail = () => {
      if (!res.headersSent) send(res, 500, 'Read error');
      else res.destroy();
      resolve();
    };
    stream.on('error', fail);
    res.on('close', () => {
      stream.destroy();
      resolve();
    });
    if (coding) {
      const z = createEncoder(coding, end - start + 1);
      z.on('error', fail);
      z.on('end', resolve);
      stream.pipe(z).pipe(res);
    } else {
      stream.on('end', resolve);
      stream.pipe(res);
    }
  });
}

export interface ImportServerOptions {
  /**
   * Подключить и к `vite preview` (только для сборки `build:local` → dist-local: Lighthouse на
   * реальных данных). Обычный `build` + `preview` выгрузку не видит.
   */
  preview?: boolean;
}

/** URL выгрузки в приложении — тот же, что строит src/data/local-json.ts (importUrl). */
export const CARS_JSON_URL = `${IMPORT_PREFIX}/cars.json`;

/**
 * `<link rel="preload">` для cars.json прямо в index.html: данные качаются параллельно с бандлом,
 * а не после него (dev и сборка build:local; в обычной сборке плагин выключен).
 */
export function preloadImportData(enabled: boolean): Plugin {
  let base = '/';
  return {
    name: 'foxcars:preload-import-data',
    configResolved(config) {
      base = config.base;
    },
    transformIndexHtml: {
      order: 'post',
      handler(_html, ctx) {
        if (!enabled) return [];
        const tags: HtmlTagDescriptor[] = [
          {
            tag: 'link',
            attrs: { rel: 'preload', href: CARS_JSON_URL, as: 'fetch', crossorigin: 'anonymous' },
            injectTo: 'head',
          },
        ];
        // сборка build:local: чанк разбора выгрузки (динамический импорт) — тоже сразу, не после бандла
        for (const chunk of Object.values(ctx.bundle ?? {})) {
          if (chunk.type === 'chunk' && chunk.name === 'local-json') {
            tags.push({
              tag: 'link',
              attrs: { rel: 'modulepreload', crossorigin: '', href: `${base}${chunk.fileName}` },
              injectTo: 'head',
            });
          }
        }
        return tags;
      },
    },
  };
}

/** Vite-плагин: dev-сервер (и preview, если разрешено). В `vite build` не участвует. */
export function importDevServer(dir: string, options: ImportServerOptions = {}): Plugin {
  const mount = (middlewares: Connect.Server) => {
    const handle = createImportHandler(dir);
    middlewares.use(IMPORT_PREFIX, (req, res, next) => {
      handle(req, res).catch(next);
    });
  };
  return {
    name: 'foxcars:import-dev-server',
    apply: 'serve',
    configureServer(server) {
      mount(server.middlewares);
    },
    configurePreviewServer(server) {
      if (options.preview) mount(server.middlewares);
    },
  };
}
