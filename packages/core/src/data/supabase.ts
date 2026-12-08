/**
 * Supabase без SDK: PostgREST (все строки выборки порциями) и публичный бакет Storage (кадры по размерам).
 *
 * Модуль без импортов и без DOM: его читают и приложение (чанк загрузки данных), и vite.config приложения —
 * `<link rel="preload">` первой порции в index.html (адрес обязан совпасть с запросом приложения символ в символ,
 * иначе браузер скачает порцию дважды). Vite грузит такие файлы из конфига напрямую в Node (вычитание типов) →
 * только стираемый TypeScript и никаких импортов.
 */

/** Предел PostgREST на один ответ (max-rows у Supabase по умолчанию) — размер порции. */
export const POSTGREST_PAGE = 1000;

export interface PostgrestPageQuery {
  /**
   * Таблица или представление (как `.from('cars')` в supabase-js). Имя поля — не английское слово «таблица»:
   * Tailwind сканирует исходники ядра и сделал бы из него лишнюю CSS-утилиту в каждом приложении.
   */
  from: string;
  /** Параметр `select`: колонки и вложенные таблицы — `id,title,car_photos(position,path,w,h)`. */
  select: string;
  /** Фильтры PostgREST — параметры в этом порядке: `{ status: 'eq.published' }`. */
  filters?: Readonly<Record<string, string>>;
  /** Параметр `order`: `source_post_id.desc`. Нужен стабильный порядок, иначе порции перекрываются. */
  order: string;
  /** Размер порции (по умолчанию POSTGREST_PAGE). */
  limit?: number;
}

/**
 * Адрес одной порции выборки. Ключ (publishable) — в адресе, а не в заголовке: тогда запрос из fetch совпадает
 * с `<link rel="preload">` (у него нет своих заголовков); шлюз Supabase сам переносит `?apikey=` в заголовок.
 * Порядок параметров постоянный: select, фильтры, order, limit, offset, apikey.
 */
export function postgrestPageUrl(base: string, key: string, query: PostgrestPageQuery, offset = 0): string {
  const q = new URLSearchParams({
    select: query.select,
    ...query.filters,
    order: query.order,
    limit: String(query.limit ?? POSTGREST_PAGE),
    offset: String(offset),
    apikey: key,
  });
  return `${base}/rest/v1/${query.from}?${q.toString()}`;
}

/**
 * Все строки выборки: порции подряд, пока очередная не окажется короче `pageSize`. Запрос — голый `fetch(url)`, без
 * своих заголовков и опций: первая порция должна совпасть с `<link rel="preload">` из index.html.
 */
export async function fetchAllPages<Row = Record<string, unknown>>(
  pageUrl: (offset: number) => string,
  pageSize: number = POSTGREST_PAGE,
): Promise<Row[]> {
  const out: Row[] = [];
  for (let offset = 0; ; offset += pageSize) {
    const res = await fetch(pageUrl(offset));
    if (!res.ok) throw new Error(`Supabase: HTTP ${String(res.status)}`);
    const rows = (await res.json()) as Row[];
    out.push(...rows);
    if (rows.length < pageSize) return out;
  }
}

/**
 * Кадр из публичного бакета Storage: `src` — путь кадра без размера (`29167/01`), файлы лежат как
 * `<src>-400.webp` / `<src>-1080.webp`. Части пути кодируются, «/» остаётся.
 */
export function publicPhotoUrl(base: string, bucket: string, src: string, size: number, ext = 'webp'): string {
  const path = src.split('/').map(encodeURIComponent).join('/');
  return `${base}/storage/v1/object/public/${bucket}/${path}-${String(size)}.${ext}`;
}
