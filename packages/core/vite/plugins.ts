/** Плагины Vite, общие для приложений каталога. Грузятся из vite.config в Node — из `vite` только типы. */
import type { HtmlTagDescriptor, Plugin } from 'vite';

/**
 * DEV-ONLY, по желанию: эмулятор Telegram (tma-devkit) для проверки Mini App без Telegram.
 * `TMA_DEVKIT=http://localhost:5188` (адрес панели tma-devkit, она отдаёт /tma-devkit.js) → скрипт
 * эмулятора первым в <head>; он спит, пока в адресе нет `#tma_devkit=<конфиг>`. В сборку не попадает.
 */
export function tmaDevkitMock(panelUrl: string | undefined): Plugin {
  return {
    name: 'catalog-kit:tma-devkit-mock',
    apply: 'serve',
    transformIndexHtml() {
      if (!panelUrl || !/^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(panelUrl)) return [];
      return [{ tag: 'script', attrs: { src: `${panelUrl}/tma-devkit.js` }, injectTo: 'head-prepend' }];
    },
  };
}

export interface SupabasePreloadOptions {
  /** `VITE_SUPABASE_URL`; не задан (источник не Supabase) — плагин ничего не добавляет. */
  url: string | undefined;
  /** `VITE_SUPABASE_PUBLISHABLE_KEY`. */
  key: string | undefined;
  /**
   * Адрес первой порции — ТА ЖЕ функция, что у приложения (обёртка над postgrestPageUrl из
   * `@catalog-kit/core/supabase`): иначе preload не совпадёт с запросом и порция скачается дважды.
   */
  firstPageUrl: (origin: string, key: string) => string;
  /** Имя чанка с загрузкой из Supabase (файл `src/data/supabase.ts` → `supabase`) — ему modulepreload. */
  chunkName?: string;
}

/**
 * Источник Supabase: первая порция записей грузится прямо из index.html (<link rel="preload">) — параллельно с JS,
 * а не после него; соединения с Supabase открываются заранее (preconnect: для fetch с CORS и отдельно — для картинок);
 * чанк загрузки — modulepreload.
 */
export function supabasePreload({ url, key, firstPageUrl, chunkName = 'supabase' }: SupabasePreloadOptions): Plugin {
  let base = '/';
  return {
    name: 'catalog-kit:preload-supabase',
    configResolved(config) {
      base = config.base;
    },
    transformIndexHtml: {
      order: 'post',
      handler(_html, ctx) {
        if (!url || !key) return [];
        const origin = url.replace(/\/+$/, '');
        const tags: HtmlTagDescriptor[] = [
          { tag: 'link', attrs: { rel: 'preconnect', href: origin, crossorigin: 'anonymous' }, injectTo: 'head' },
          { tag: 'link', attrs: { rel: 'preconnect', href: origin }, injectTo: 'head' },
          {
            tag: 'link',
            attrs: { rel: 'preload', href: firstPageUrl(origin, key), as: 'fetch', crossorigin: 'anonymous' },
            injectTo: 'head',
          },
        ];
        for (const chunk of Object.values(ctx.bundle ?? {})) {
          if (chunk.type === 'chunk' && chunk.name === chunkName) {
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
