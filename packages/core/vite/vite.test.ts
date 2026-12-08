import type { IndexHtmlTransformContext, IndexHtmlTransformHook, Plugin, ResolvedConfig } from 'vite';
import { describe, expect, it } from 'vitest';
import {
  catalogViteConfig,
  CORE_DEDUPE,
  localizeHtml,
  normalizeDriveLetter,
  supabasePreload,
  tmaDevkitMock,
} from './index.ts';

describe('normalizeDriveLetter', () => {
  it('буква диска — заглавная; прочие пути — как есть', () => {
    expect(normalizeDriveLetter('c:\\Users\\a\\app')).toBe('C:\\Users\\a\\app');
    expect(normalizeDriveLetter('C:\\Users\\a\\app')).toBe('C:\\Users\\a\\app');
    expect(normalizeDriveLetter('/home/a/app')).toBe('/home/a/app');
  });
});

describe('catalogViteConfig', () => {
  it('корень с заглавной «C:», dedupe — все библиотеки ядра, относительный base', () => {
    const cfg = catalogViteConfig({ appDir: 'c:\\work\\apps\\x', plugins: [], dedupe: ['maplibre-gl'] });
    expect(cfg.root).toBe('C:\\work\\apps\\x');
    expect(cfg.base).toBe('./');
    for (const lib of ['react', 'react-dom', 'react-i18next', 'i18next', 'zod', '@tanstack/react-router']) {
      expect(CORE_DEDUPE).toContain(lib);
    }
    expect(cfg.resolve?.dedupe).toEqual([...CORE_DEDUPE, 'maplibre-gl']);
    expect(cfg.build?.outDir).toBe('dist');
    expect(cfg.server?.fs?.deny).toContain('**/_import/**');
  });

  it('то, что ядро импортирует, есть в dedupe (иначе — вторая копия в бандле)', async () => {
    const { readFileSync } = await import('node:fs');
    const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as {
      peerDependencies: Record<string, string>;
    };
    expect(CORE_DEDUPE).toEqual(expect.arrayContaining(Object.keys(pkg.peerDependencies)));
  });
});

describe('localizeHtml', () => {
  const dict = { app: { title: 'Flats & more', desc: 'Тбилиси' } };

  it('{{lang}} и {{t:ключ}} → значения словаря (экранируются)', () => {
    expect(localizeHtml('<html lang="{{lang}}"><title>{{t:app.title}}</title>', { lang: 'ka', dict })).toBe(
      '<html lang="ka"><title>Flats &amp; more</title>',
    );
  });

  it('нет строки или чужая метка — ошибка', () => {
    expect(() => localizeHtml('{{t:app.nope}}', { lang: 'en', dict })).toThrow(/app\.nope/);
    expect(() => localizeHtml('{{oops}}', { lang: 'en', dict })).toThrow(/oops/);
  });
});

/** Вызвать transformIndexHtml плагина (объект с handler или функция). */
function runHtmlHook(plugin: Plugin, ctx: Partial<IndexHtmlTransformContext> = {}) {
  const hook = plugin.transformIndexHtml as IndexHtmlTransformHook | { handler: IndexHtmlTransformHook };
  const fn = typeof hook === 'function' ? hook : hook.handler;
  return fn.call({} as never, '', ctx as IndexHtmlTransformContext);
}

describe('supabasePreload', () => {
  it('preconnect ×2 + preload первой порции (тот же адрес, что у приложения) + modulepreload чанка', async () => {
    const plugin = supabasePreload({
      url: 'https://x.supabase.co/',
      key: 'sb_publishable_K',
      firstPageUrl: (origin, key) => `${origin}/rest/v1/flats?apikey=${key}`,
    });
    (plugin.configResolved as (c: ResolvedConfig) => void)({ base: './' } as ResolvedConfig);
    const bundle = {
      a: { type: 'chunk', name: 'supabase', fileName: 'assets/supabase-1.js' },
      b: { type: 'chunk', name: 'index', fileName: 'assets/index-1.js' },
    };
    const tags = await runHtmlHook(plugin, { bundle } as unknown as Partial<IndexHtmlTransformContext>);
    expect(tags).toEqual([
      { tag: 'link', attrs: { rel: 'preconnect', href: 'https://x.supabase.co', crossorigin: 'anonymous' }, injectTo: 'head' },
      { tag: 'link', attrs: { rel: 'preconnect', href: 'https://x.supabase.co' }, injectTo: 'head' },
      {
        tag: 'link',
        attrs: {
          rel: 'preload',
          href: 'https://x.supabase.co/rest/v1/flats?apikey=sb_publishable_K',
          as: 'fetch',
          crossorigin: 'anonymous',
        },
        injectTo: 'head',
      },
      {
        tag: 'link',
        attrs: { rel: 'modulepreload', crossorigin: '', href: './assets/supabase-1.js' },
        injectTo: 'head',
      },
    ]);
  });

  it('источник не Supabase — ничего', async () => {
    const plugin = supabasePreload({ url: undefined, key: 'k', firstPageUrl: () => 'x' });
    expect(await runHtmlHook(plugin)).toEqual([]);
  });
});

describe('tmaDevkitMock', () => {
  it('только адрес localhost; иначе — ничего', async () => {
    expect(await runHtmlHook(tmaDevkitMock('http://localhost:5188'))).toEqual([
      { tag: 'script', attrs: { src: 'http://localhost:5188/tma-devkit.js' }, injectTo: 'head-prepend' },
    ]);
    expect(await runHtmlHook(tmaDevkitMock('https://evil.example'))).toEqual([]);
    expect(await runHtmlHook(tmaDevkitMock(undefined))).toEqual([]);
  });
});
