/**
 * Заставка FoxCars в index.html: разметка + стили + крошечный скрипт — прямо в HTML, чтобы заставка была видна с
 * первого кадра, до бандла и шрифтов. Логотип — тот же, что в шапке (src/logo/logo.ts, контуры букв —
 * src/logo/glyphs.json), стили — src/splash/splash.css, уход — src/splash/splash.ts.
 *
 * В index.html — метка `<!--fc-splash-->` (перед #root).
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { Plugin } from 'vite';
import { APP_LANG, type AppLang } from '../src/i18n/locale.ts';
import { logoMarkup, logoViewBox, type LogoGlyphs } from '../src/logo/logo.ts';

const MARKER = '<!--fc-splash-->';

/** Скрипт сразу после разметки (до первой отрисовки): повторный показ в той же вкладке — без заставки. */
const INLINE_SCRIPT = `(function(){var s=document.getElementById('fc-splash');var fresh=/[#&]tgWebAppData=/.test(location.hash);try{if(!fresh&&sessionStorage.getItem('fc-splash')){s.remove();return}sessionStorage.setItem('fc-splash','1')}catch(e){}window.__fcSplashT0=performance.now()})();`;

export function splashMarkup(g: LogoGlyphs, lang: AppLang = APP_LANG): string {
  const sub = g.sub[lang];
  const [sx0, sy0, sx1, sy1] = sub.box;
  const subViewBox = `${String(sx0)} ${String(sy0)} ${String(sx1 - sx0)} ${String(sy1 - sy0)}`;

  return [
    '<div id="fc-splash" aria-hidden="true">',
    '<div class="fcs-bg"></div>',
    '<div class="fcs-stage">',
    '<svg class="fcs-ring" viewBox="0 0 200 200">',
    '<g transform="rotate(-90 100 100)">',
    '<circle class="fcs-track" cx="100" cy="100" r="96"/>',
    '<circle class="fcs-comet" cx="100" cy="100" r="96" pathLength="1"/>',
    '</g></svg>',
    `<svg class="fcs-logo" viewBox="${logoViewBox(g)}">${logoMarkup(g, { id: 'fcs', splash: true })}</svg>`,
    `<svg class="fcs-sub" viewBox="${subViewBox}"><path d="${sub.d}"/></svg>`,
    '</div></div>',
    `<script>${INLINE_SCRIPT}</script>`,
  ].join('');
}

/** Без комментариев и лишних пробелов (CSS встраивается в каждый ответ index.html). */
export function minifyCss(css: string): string {
  return css
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\s+/g, ' ')
    .replace(/\s*([{}:;,>])\s*/g, '$1')
    .replace(/;}/g, '}')
    .trim();
}

/** `srcDir` — папка src приложения (там splash/splash.css и logo/glyphs.json). */
export function splashPlugin(srcDir: string): Plugin {
  const read = (name: string) => readFileSync(path.join(srcDir, name), 'utf8');
  return {
    name: 'foxcars:splash',
    transformIndexHtml: {
      order: 'pre',
      handler(html) {
        if (!html.includes(MARKER)) throw new Error(`index.html: нет метки ${MARKER} для заставки`);
        const glyphs = JSON.parse(read('logo/glyphs.json')) as LogoGlyphs;
        return {
          html: html.replace(MARKER, splashMarkup(glyphs)),
          tags: [{ tag: 'style', children: minifyCss(read('splash/splash.css')), injectTo: 'head' }],
        };
      },
    },
  };
}
