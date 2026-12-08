/**
 * Помощники e2e-тестов (Playwright) — без зависимости от Playwright: страница описана по форме (`TextPage`),
 * настоящий `Page` под неё подходит. Проверка «на странице нет ни одной буквы письменности X»: английский
 * интерфейс без кириллицы (FoxCars), русский — без грузинского, грузинский — без кириллицы (Тбилиси).
 */

/** Письменности Unicode (`\p{Script=…}`), которые проверяем. */
export type UnicodeScript = 'Cyrillic' | 'Georgian' | 'Latin';

/** Слова (куски без пробелов), в которых есть хоть одна буква из `scripts`. */
export function findScriptWords(text: string, scripts: UnicodeScript | readonly UnicodeScript[]): string[] {
  const list = typeof scripts === 'string' ? [scripts] : scripts;
  const letters = list.map((s) => `\\p{Script=${s}}`).join('');
  return text.match(new RegExp(`\\S*[${letters}]\\S*`, 'gu')) ?? [];
}

/** То, что нужно от страницы Playwright: видимый текст элемента. */
export interface TextPage {
  locator(selector: string): { innerText(): Promise<string> };
}

/**
 * Слова письменности `scripts` во всём видимом тексте страницы (`body`). В тесте:
 * `expect(await visibleScriptWords(page, 'Cyrillic')).toEqual([])` — в отчёте сразу видно, какие слова.
 */
export async function visibleScriptWords(
  page: TextPage,
  scripts: UnicodeScript | readonly UnicodeScript[],
): Promise<string[]> {
  return findScriptWords(await page.locator('body').innerText(), scripts);
}
