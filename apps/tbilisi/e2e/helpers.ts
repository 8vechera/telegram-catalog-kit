import { visibleScriptWords, type UnicodeScript } from '@catalog-kit/core/testing';
import { expect, type Locator, type Page } from '@playwright/test';

export type Lang = 'en' | 'ru' | 'ka';

/** Ожидания по языку: заголовок, «Назад», счётчик, чужие письменности (EN — ни кириллицы, ни грузинского…). */
export const LANGS: readonly {
  lang: Lang;
  title: string;
  back: string;
  found: RegExp;
  forbidden: readonly UnicodeScript[];
}[] = [
  { lang: 'en', title: 'Flats for rent', back: 'Back', found: /^(\d+) flats?$/, forbidden: ['Cyrillic', 'Georgian'] },
  { lang: 'ru', title: 'Аренда квартир', back: 'Назад', found: /^(\d+) квартир[аы]?$/, forbidden: ['Georgian'] },
  { lang: 'ka', title: 'ბინები ქირით', back: 'უკან', found: /^(\d+) ბინა$/, forbidden: ['Cyrillic'] },
];

/** Всего выдуманных квартир (src/data/fixtures.ts). */
export const FIXTURE_COUNT = 30;

/** Язык до загрузки страницы — как выбор пользователя (createAppI18n читает localStorage). */
export async function useLanguage(page: Page, lang: Lang): Promise<void> {
  await page.addInitScript((l) => {
    localStorage.setItem('tbilisi.lang', l);
  }, lang);
}

export function cards(page: Page): Locator {
  return page.getByTestId('listing-card');
}

/** «30 flats» / «30 квартир» / «30 ბინა» → 30. */
export async function foundCount(page: Page, re: RegExp): Promise<number> {
  const el = page.getByTestId('found-count').locator('span').first();
  await expect(el).toHaveText(re);
  const text = await el.innerText();
  return Number(re.exec(text.trim())?.[1] ?? Number.NaN);
}

export async function openCatalog(page: Page, hash = '#/'): Promise<void> {
  await page.goto(`/${hash}`);
  await expect(cards(page).first()).toBeVisible();
}

/**
 * Слова чужих письменностей во всём видимом тексте. Переключатель языка исключён нарочно: в нём все три языка
 * («EN · RU · ქა») на любой странице.
 */
export async function foreignWords(page: Page, scripts: readonly UnicodeScript[]): Promise<string[]> {
  const sw = page.locator('[data-lang-switch]');
  await sw.evaluateAll((els) => {
    for (const el of els) (el as HTMLElement).style.display = 'none';
  });
  try {
    return await visibleScriptWords(page, scripts);
  } finally {
    await sw.evaluateAll((els) => {
      for (const el of els) (el as HTMLElement).style.display = '';
    });
  }
}

/** Копия FIXTURE_SAME_SPOT (src/data/fixtures.ts): две квартиры в одной точке Ваке. */
export const SAME_SPOT = { lat: 41.7091, lng: 44.7618 } as const;

/**
 * Подложка карты без сети: стиль OpenFreeMap → пустой стиль с одним фоном (тайлов и шрифтов он не просит); `fail` —
 * стиль не отдаётся (карта показывает запасной экран). Метки — HTML, им подложка не нужна.
 */
export async function mockMapStyle(page: Page, mode: 'ok' | 'fail' = 'ok'): Promise<void> {
  await page.route('https://tiles.openfreemap.org/**', async (route) => {
    if (mode === 'fail' || !route.request().url().includes('/styles/')) {
      await route.fulfill({ status: 503, body: '' });
      return;
    }
    await route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({
        version: 8,
        sources: {},
        layers: [{ id: 'background', type: 'background', paint: { 'background-color': '#ffffff' } }],
      }),
    });
  });
}

/* ------------------------------------------------------------------------------------------------
 * Mini App: запуск «как из Telegram» + поддельный клиент Telegram
 * SDK — настоящий telegram-web-app.js (нужна сеть, как в e2e FoxCars). Клиент подменяем там, где его ищет SDK:
 * `window.TelegramWebviewProxy.postEvent` (так SDK говорит с приложением Telegram на iOS / Android); ответить можно
 * через `Telegram.WebView.receiveEvent`, как присылает настоящий клиент. Так проверяется наш код вместе с SDK.
 * --------------------------------------------------------------------------------------------- */

export const TG_USER = { id: 4242, first_name: 'Test', username: 'e2e_user', language_code: 'en' } as const;

/** initData из параметров запуска (подпись не настоящая — её проверяет только функция tbilisi-lead). */
export const TG_INIT_DATA = `user=${encodeURIComponent(JSON.stringify(TG_USER))}&auth_date=1700000000&hash=00`;

/** Адрес запуска Mini App: параметры Telegram в hash (приложение заменит их на `#/`). */
export function tgLaunchUrl(extra = ''): string {
  return `/#tgWebAppData=${encodeURIComponent(TG_INIT_DATA)}&tgWebAppVersion=8.0&tgWebAppPlatform=ios${extra}`;
}

interface PostedEvent {
  type: string;
  data: unknown;
}

/** Поддельный клиент Telegram — до загрузки страницы: записывает все события SDK (`posted(page)`), сам не отвечает. */
export async function fakeTelegramClient(page: Page): Promise<void> {
  await page.addInitScript(() => {
    interface Win {
      __tgPosted: { type: string; data: unknown }[];
      TelegramWebviewProxy: { postEvent: (type: string, data: string) => void };
    }
    const w = window as unknown as Win;
    w.__tgPosted = [];
    w.TelegramWebviewProxy = {
      postEvent(type, data) {
        w.__tgPosted.push({ type, data: data ? (JSON.parse(data) as unknown) : null });
      },
    };
  });
}

/** События, которые приложение отправило в Telegram (через SDK). */
export async function posted(page: Page): Promise<PostedEvent[]> {
  return page.evaluate(() => (window as unknown as { __tgPosted: PostedEvent[] }).__tgPosted);
}

/** Карта создана и метки расставлены. */
export async function waitForMap(page: Page): Promise<void> {
  await expect(page.locator('.maplibregl-canvas')).toBeVisible();
  await expect(page.locator('[data-testid="map-pin"], [data-testid="map-cluster"]').first()).toBeVisible();
}
