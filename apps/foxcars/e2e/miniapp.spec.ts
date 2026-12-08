import { expect, test, type Page } from '@playwright/test';
import { cards, foundCount } from './helpers';

/**
 * Режим Mini App на prod-сборке: параметры запуска — как их кладёт Telegram (в hash), SDK — настоящий
 * telegram-web-app.js (нужна сеть): кнопки Telegram, лого, startapp. Поломки конкретного бандла
 * (01.12: две копии React в бандле) ловит дымовая проверка в scripts/deploy-demo.ts — на том
 * самом бандле, что уходит на сайт.
 */
const initData = `user=${encodeURIComponent(JSON.stringify({ id: 1, first_name: 'Test' }))}&auth_date=1700000000&hash=00`;
const launch = (extra = ''): string =>
  `/#tgWebAppData=${encodeURIComponent(initData)}&tgWebAppVersion=8.0&tgWebAppPlatform=ios${extra}`;

interface TgButtons {
  Telegram: { WebApp: { BackButton: { isVisible: boolean }; MainButton: { isVisible: boolean; text: string } } };
}
const tgState = (page: Page) =>
  page.evaluate(() => {
    const wa = (window as unknown as TgButtons).Telegram.WebApp;
    return { back: wa.BackButton.isVisible, main: wa.MainButton.isVisible, mainText: wa.MainButton.text };
  });

function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  return errors;
}

test.describe('Mini App (режим Telegram, prod-сборка)', () => {
  test('каталог → машина (кнопки Telegram) → лого → главная', async ({ page }) => {
    const errors = collectErrors(page);
    await page.goto(launch());
    await expect(cards(page).first()).toBeVisible();
    await expect(page).toHaveURL(/#\/$/); // параметры запуска убраны из адреса
    await expect(page.locator('html')).toHaveClass(/in-telegram/);
    expect(await foundCount(page)).toBe(40);
    const logo = page.getByRole('link', { name: 'FoxCars — home' });
    await expect(logo).toBeVisible();

    await cards(page).first().click();
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    // своей «Назад» нет — нативная кнопка Telegram; MainButton не используем (01.12: заявка — кнопкой
    // «Связаться с менеджером» на странице)
    await expect(page.getByRole('button', { name: 'Back to catalog' })).toHaveCount(0);
    await expect.poll(() => tgState(page)).toMatchObject({ back: true, main: false });
    await expect(page.getByRole('button', { name: 'Contact a manager' })).toBeVisible();

    await logo.click();
    await expect(page).toHaveURL(/#\/$/);
    await expect(cards(page).first()).toBeVisible();
    await expect.poll(() => tgState(page)).toMatchObject({ back: false, main: false });
    expect(errors).toEqual([]);
  });

  test('во весь экран: на телефоне просим у Telegram; шапка — под строкой состояния, логотип — между кнопками Telegram', async ({
    page,
  }) => {
    const posted: string[] = [];
    page.on('console', (m) => {
      if (m.text().includes('postEvent')) posted.push(m.text());
    });
    await page.goto(launch()); // платформа ios, Bot API 8.0
    await expect(cards(page).first()).toBeVisible();
    expect(posted.join(' ')).toContain('web_app_request_fullscreen');
    await expect(page.locator('html')).not.toHaveClass(/tg-fullscreen/); // Telegram ещё не ответил

    // ответ Telegram (как шлёт клиент на iPhone с вырезом): полный экран, строка состояния 59 px,
    // полоса кнопок «Закрыть» / «⋯» — 46 px; через настоящий SDK (он ставит --tg-*-inset-* и событие)
    const insets = { top: 59, controls: 46 };
    await page.evaluate(({ top, controls }) => {
      const wv = (window as unknown as { Telegram: { WebView: { receiveEvent: (e: string, d: unknown) => void } } })
        .Telegram.WebView;
      wv.receiveEvent('safe_area_changed', { top, bottom: 34, left: 0, right: 0 });
      wv.receiveEvent('content_safe_area_changed', { top: controls, bottom: 0, left: 0, right: 0 });
      wv.receiveEvent('fullscreen_changed', { is_fullscreen: true });
    }, insets);
    await expect(page.locator('html')).toHaveClass(/tg-fullscreen/);
    const logo = await page.locator('svg[data-brand-logo]').boundingBox();
    const middle = (logo?.y ?? 0) + (logo?.height ?? 0) / 2;
    expect(Math.abs(middle - (insets.top + insets.controls / 2))).toBeLessThanOrEqual(1);
    expect(logo?.height ?? 99).toBeLessThanOrEqual(insets.controls);
    // поиск — ниже полосы кнопок Telegram
    const search = await page.getByRole('searchbox', { name: 'Search the catalog' }).boundingBox();
    expect(search?.y ?? 0).toBeGreaterThan(insets.top + insets.controls);

    await page.evaluate(() => {
      (window as unknown as { Telegram: { WebView: { receiveEvent: (e: string, d: unknown) => void } } }).Telegram.WebView.receiveEvent(
        'fullscreen_changed',
        { is_fullscreen: false },
      );
    });
    await expect(page.locator('html')).not.toHaveClass(/tg-fullscreen/);
  });

  test('компьютер (Telegram Desktop) — во весь экран не просим', async ({ page }) => {
    const posted: string[] = [];
    page.on('console', (m) => {
      if (m.text().includes('postEvent')) posted.push(m.text());
    });
    await page.goto(launch().replace('tgWebAppPlatform=ios', 'tgWebAppPlatform=tdesktop'));
    await expect(cards(page).first()).toBeVisible();
    expect(posted.join(' ')).toContain('web_app_ready'); // SDK живой
    expect(posted.join(' ')).not.toContain('web_app_request_fullscreen');
  });

  test('startapp=car_1005 → сразу страница машины', async ({ page }) => {
    const errors = collectErrors(page);
    await page.goto(launch('&tgWebAppStartParam=car_1005'));
    await expect(page).toHaveURL(/#\/car\/fc-1005$/);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    expect(errors).toEqual([]);
  });
});
