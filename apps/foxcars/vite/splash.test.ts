import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { logoMarkup, logoViewBox, type LogoGlyphs } from '../src/logo/logo';
import { minifyCss, splashMarkup } from './splash';

const srcDir = path.join(import.meta.dirname, '..', 'src');
const glyphs = JSON.parse(readFileSync(path.join(srcDir, 'logo', 'glyphs.json'), 'utf8')) as LogoGlyphs;

describe('заставка: разметка', () => {
  const html = splashMarkup(glyphs);

  it('логотип — тот же, что в шапке (тот же viewBox и те же контуры), плюс контуры F и X для прорисовки', () => {
    expect(html).toContain(`<svg class="fcs-logo" viewBox="${logoViewBox(glyphs)}">`);
    // шапка рисует logoMarkup без splash — всё, кроме контуров прорисовки, совпадает
    const header = logoMarkup(glyphs, { id: 'fcs' });
    const splash = logoMarkup(glyphs, { id: 'fcs', splash: true });
    expect(splash.startsWith(header)).toBe(true);
    expect(html).toContain(splash);
    const letters = [...html.matchAll(/class="fcs-o" style="--i:(\d+)"/g)].map((m) => Number(m[1]));
    expect(letters).toEqual([0, 1]); // F и X — по одному контуру (перекрытия склеены в scripts/logo-glyphs.py)
  });

  it('в логотипе: F и X «хромом», колесо (вращается отдельно от сдвига), CARS и две черты', () => {
    expect(html).toMatch(/<g class="fcl-fox" fill="url\(#fcs-chrome\)">/);
    expect(html).toMatch(/<g class="fcl-roll"><g transform="translate\([\d.]+ -50\)"><g class="fcl-spin">/);
    expect(html.match(/class="fcl-line"/g)).toHaveLength(2);
    // CSS-анимации — только на группах без атрибута transform (иначе CSS заменил бы его)
    expect(html).toMatch(/<g class="fcl-cars" style="[^"]+"><path transform=/);
    expect(html).not.toMatch(/class="fcl-(roll|spin|cars|line)"[^>]* transform=/);
  });

  it('подпись — на языке интерфейса: «CATALOG» (en) / «КАТАЛОГ» (ru)', () => {
    expect(glyphs.sub.en.text).toBe('CATALOG');
    expect(glyphs.sub.ru.text).toBe('КАТАЛОГ');
    expect(html).toContain(`<path d="${glyphs.sub.en.d}"/>`); // язык по умолчанию — src/i18n/locale.ts (en)
    expect(html).not.toContain(glyphs.sub.ru.d);
    expect(splashMarkup(glyphs, 'ru')).toContain(`<path d="${glyphs.sub.ru.d}"/>`);
  });

  it('оранжевого кольца нет (убрано 02.12): только бледная дорожка и огонёк', () => {
    expect(html).not.toContain('fcs-rim');
    expect(html).toContain('<circle class="fcs-track"');
    expect(html).toContain('<circle class="fcs-comet"');
  });

  it('скрипт идёт сразу после разметки и не ломает HTML', () => {
    expect(html.startsWith('<div id="fc-splash" aria-hidden="true">')).toBe(true);
    expect(html).toMatch(/<\/div><script>\(function\(\)\{.*__fcSplashT0=performance\.now\(\)\}\)\(\);<\/script>$/);
    expect(html.match(/<div/g)?.length).toBe(html.match(/<\/div>/g)?.length);
    expect(html.match(/<svg/g)?.length).toBe(html.match(/<\/svg>/g)?.length);
    expect(html.match(/<g[ >]/g)?.length).toBe(html.match(/<\/g>/g)?.length);
  });
});

describe('minifyCss', () => {
  it('убирает комментарии и пробелы, не ломая calc и селекторы', () => {
    const css = minifyCss(`/* x */
#a .b:first-child {
  animation: d 1s ease calc(0.25s + var(--i) * 0.06s) forwards;
  color: rgb(1 2 3 / 0.5);
}`);
    expect(css).toBe('#a .b:first-child{animation:d 1s ease calc(0.25s + var(--i) * 0.06s) forwards;color:rgb(1 2 3 / 0.5)}');
  });

  it('настоящий splash.css: в выходе нет комментариев, есть все ключевые кадры', () => {
    const css = minifyCss(readFileSync(path.join(srcDir, 'splash', 'splash.css'), 'utf8'));
    expect(css).not.toContain('/*');
    for (const k of ['fcs-draw', 'fcs-orbit', 'fcs-show', 'fcs-hide', 'fcs-rise', 'fcs-grow', 'fcs-roll', 'fcs-roll-spin', 'fcs-gone']) {
      expect(css).toContain(`@keyframes ${k}{`);
    }
    expect(css).toContain('.fc-splash-fly [data-brand-logo]{opacity:0}');
  });
});
