import { visibleScriptWords } from '@catalog-kit/core/testing';
import { expect, type Locator, type Page } from '@playwright/test';

/** «40 cars found» → 40 (язык интерфейса — src/i18n/locale.ts). */
export async function foundCount(page: Page): Promise<number> {
  const text = await page.getByText(/^[\d,]+ cars? found/).innerText();
  return Number(/^[\d,]+/.exec(text)?.[0].replace(/,/g, '') ?? Number.NaN);
}

/** Весь видимый текст страницы — без кириллицы (интерфейс на английском, 02.12). Проверка — ядро (любая письменность). */
export async function expectNoCyrillic(page: Page): Promise<void> {
  expect(await visibleScriptWords(page, 'Cyrillic')).toEqual([]);
}

/**
 * Цветные акценты внутри `scope`: насыщенные цвета текста, фона, рамок и рамки фокуса (решено на ревью 02.12 — в
 * карточках, в объявлении и в листе фильтров без оранжевого / зелёного / красного). Цвет переводится в sRGB через canvas (Tailwind 4 отдаёт
 * oklab / color-mix). Насыщенным считается S > 0,45 и V > 0,3 (тёмно-синий текст светлой темы — не акцент).
 */
export async function accentColors(scope: Locator): Promise<string[]> {
  return scope.evaluate((root) => {
    const ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('нет canvas');
    const rgba = (css: string): number[] => {
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = '#000';
      ctx.fillStyle = css;
      ctx.fillRect(0, 0, 1, 1);
      return [...ctx.getImageData(0, 0, 1, 1).data];
    };
    const found: string[] = [];
    for (const el of [root, ...root.querySelectorAll('*')]) {
      if (!(el instanceof HTMLElement) || el.closest('svg')) continue;
      const cs = getComputedStyle(el);
      if (cs.visibility === 'hidden' || cs.display === 'none') continue;
      for (const prop of ['color', 'backgroundColor', 'borderTopColor', 'outlineColor'] as const) {
        if (prop === 'borderTopColor' && cs.borderTopWidth === '0px') continue;
        if (prop === 'outlineColor' && (cs.outlineStyle === 'none' || cs.outlineWidth === '0px')) continue;
        const [r = 0, g = 0, b = 0, a = 0] = rgba(cs[prop]);
        const max = Math.max(r, g, b);
        const min = Math.min(r, g, b);
        const s = max === 0 ? 0 : (max - min) / max;
        if (a > 20 && s > 0.45 && max / 255 > 0.3) {
          const text = el.textContent.trim().slice(0, 24);
          found.push(`${el.tagName.toLowerCase()} «${text}» ${prop}: rgb(${String(r)} ${String(g)} ${String(b)})`);
        }
      }
    }
    return found;
  });
}

/** Карточки каталога (ссылки на страницы машин). */
export function cards(page: Page): Locator {
  return page.locator('main a[href*="/car/"]');
}

/** Число в конце подписи варианта фильтра: «Gasoline 12» → 12. */
export function trailingNumber(text: string): number {
  return Number(/(\d+)\s*$/.exec(text.trim())?.[1] ?? Number.NaN);
}

/** Подписи вариантов в группе фильтра → { значение: число }. */
export async function facetCounts(group: Locator): Promise<Record<string, number>> {
  const labels = await group.locator('label').allInnerTexts();
  const out: Record<string, number> = {};
  for (const raw of labels) {
    const text = raw.replace(/\s+/g, ' ').trim();
    out[text.replace(/\s*\d+$/, '')] = trailingNumber(text);
  }
  return out;
}

/** Счётчик карусели «3 / 12» (видимая часть, без текста для скринридера). */
export function galleryCounter(page: Page): Locator {
  return page.getByTestId('gallery-counter').locator('span[aria-hidden="true"]');
}

export function lightboxCounter(page: Page): Locator {
  return page.getByTestId('lightbox-counter').locator('span[aria-hidden="true"]');
}

/** Открыть каталог и дождаться карточек. */
export async function openCatalog(page: Page, hash = '#/'): Promise<void> {
  await page.goto(`/${hash}`);
  await expect(cards(page).first()).toBeVisible();
}
