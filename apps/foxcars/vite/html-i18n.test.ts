import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { localizeHtml } from './html-i18n';

const indexHtml = readFileSync(path.join(import.meta.dirname, '..', 'index.html'), 'utf8');

describe('index.html на языке интерфейса', () => {
  it('en: lang, заголовок, описание, noscript; меток не осталось', () => {
    const html = localizeHtml(indexHtml, 'en');
    expect(html).toContain('<html lang="en">');
    expect(html).toContain('<title>FoxCars — US auction car catalog</title>');
    expect(html).toContain('<meta name="description" content="Catalog of cars from US auctions" />');
    expect(html).toContain('<noscript>The catalog needs JavaScript.</noscript>');
    expect(html).not.toContain('{{');
  });

  it('ru: те же места — по-русски', () => {
    const html = localizeHtml(indexHtml, 'ru');
    expect(html).toContain('<html lang="ru">');
    expect(html).toContain('<title>FoxCars — каталог авто из США</title>');
  });

  it('нет строки в словаре или чужая метка — ошибка; значения экранируются', () => {
    expect(() => localizeHtml('<title>{{t:app.nope}}</title>', 'en')).toThrow(/app\.nope/);
    expect(() => localizeHtml('<p>{{oops}}</p>', 'en')).toThrow(/oops/);
    expect(localizeHtml('<p>{{t:damageGroups.theft}}</p>', 'en')).toBe('<p>Theft &amp; vandalism</p>');
  });
});
