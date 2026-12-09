/**
 * DEV-ONLY: раздаёт выгрузку apps/tbilisi/_import/ по адресу /__import/* — только `vite serve` (apply: 'serve'), в
 * preview и в сборку не попадает; папка вне public/ и в .gitignore (данные клиента).
 * Белый список вместо «всей папки»: listings.json, фото `photos/<id>/<NN>-400|1080.webp` и аватар канала. Остальное
 * (lots.json, posts/, sources.json, макеты…) → 404. В пути только цифры и латиница — выйти за папку нечем.
 *
 * Здесь же — название канала для шапки в dev (`readDevBrand`): берётся из _import/channel/meta.json при запуске,
 * в git и в production-сборку не попадает.
 */
import { promises as fs } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import path from 'node:path';
import type { Plugin } from 'vite';

export const IMPORT_PREFIX = '/__import';

const ALLOWED: readonly RegExp[] = [
  /^\/listings\.json$/,
  /^\/photos\/\d{1,9}\/\d{2}-(?:400|1080)\.webp$/,
  /^\/channel\/avatar\.jpg$/,
];

const MIME: Readonly<Record<string, string>> = {
  '.json': 'application/json; charset=utf-8',
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
};

/** Путь (уже без /__import и без ?query) — из белого списка. */
export function isAllowedImportPath(p: string): boolean {
  return ALLOWED.some((re) => re.test(p));
}

/** Что обработчику нужно от запроса и ответа Node (тесты подставляют простые объекты). */
export type ImportRequest = Pick<IncomingMessage, 'url' | 'method'>;
export type ImportResponse = Pick<ServerResponse, 'statusCode' | 'setHeader'> & { end(body?: Buffer | string): unknown };

function send(res: ImportResponse, status: number): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(String(status));
}

/** Обработчик запросов (req.url — уже без префикса /__import: так режет connect). */
export function createImportHandler(rootDir: string) {
  const root = path.resolve(rootDir);
  return async function handle(req: ImportRequest, res: ImportResponse): Promise<void> {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      send(res, 405);
      return;
    }
    const urlPath = (req.url ?? '/').split('?')[0] ?? '/';
    if (!isAllowedImportPath(urlPath)) {
      send(res, 404);
      return;
    }
    const file = path.join(root, ...urlPath.split('/').filter(Boolean));
    let body: Buffer;
    try {
      body = await fs.readFile(file);
    } catch {
      send(res, 404);
      return;
    }
    res.statusCode = 200;
    res.setHeader('Content-Type', MIME[path.extname(file)] ?? 'application/octet-stream');
    res.setHeader('Content-Length', String(body.length));
    res.setHeader('Cache-Control', 'no-cache');
    res.end(req.method === 'HEAD' ? undefined : body);
  };
}

/** Плагин: /__import/* в dev-сервере. `enabled = false` (e2e на фикстурах, Supabase) — не раздаёт ничего. */
export function importDevServer(rootDir: string, enabled: boolean): Plugin {
  return {
    name: 'tbilisi:import-dev-server',
    apply: 'serve',
    configureServer(server) {
      if (!enabled) return;
      const handle = createImportHandler(rootDir);
      server.middlewares.use(IMPORT_PREFIX, (req, res, next) => {
        handle(req, res).catch(next);
      });
    },
  };
}

/** «Квартиры в городе | City Flats» → «City Flats» (часть названия канала после «|»); нет — null. */
export function brandFromTitle(title: unknown): string | null {
  if (typeof title !== 'string') return null;
  const parts = title.split('|').map((s) => s.trim()).filter(Boolean);
  const name = parts.at(-1);
  return name ?? null;
}

export interface DevBrand {
  name: string | null;
  avatar: string | null;
}

/** Название и аватар канала из _import/channel/ (только dev; файлов нет — null). */
export async function readDevBrand(importDir: string): Promise<DevBrand> {
  let name: string | null = null;
  try {
    const meta: unknown = JSON.parse(await fs.readFile(path.join(importDir, 'channel', 'meta.json'), 'utf8'));
    name = brandFromTitle(typeof meta === 'object' && meta !== null ? (meta as Record<string, unknown>)['title'] : null);
  } catch {
    /* нет выгрузки — нейтральное название */
  }
  let avatar: string | null = null;
  try {
    await fs.access(path.join(importDir, 'channel', 'avatar.jpg'));
    avatar = `${IMPORT_PREFIX}/channel/avatar.jpg`;
  } catch {
    /* нет аватара — монограмма */
  }
  return { name, avatar };
}
