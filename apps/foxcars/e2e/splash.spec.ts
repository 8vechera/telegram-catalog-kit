import { expect, test } from '@playwright/test';
import { cards } from './helpers';

/**
 * Заставка (index.html + src/splash): видна с первого кадра, уходит сама, когда пришли лоты, и не возвращается
 * при перезагрузке в той же вкладке; новый запуск Mini App (параметры Telegram в адресе) — снова с заставкой.
 */
const splash = '#fc-splash';
const initData = `user=${encodeURIComponent(JSON.stringify({ id: 1, first_name: 'Test' }))}&auth_date=1700000000&hash=00`;

test.describe('заставка', () => {
  test('видна сразу, уходит после загрузки; логотип в шапке на месте', async ({ page }) => {
    // не ждать load: под нагрузкой (2 браузера параллельно) заставка успевает отыграть и уйти до него
    await page.goto('/', { waitUntil: 'commit' });
    await expect(page.locator(splash)).toBeVisible();
    // пока заставка на экране, она перехватывает касания (карточек под ней не видно)
    await expect(page.locator(splash)).toHaveCSS('pointer-events', 'auto');

    await expect(page.locator(splash)).toHaveCount(0, { timeout: 10_000 });
    await expect(cards(page).first()).toBeVisible();
    const logo = page.getByRole('link', { name: 'FoxCars — home' });
    await expect(logo).toBeVisible();
    await expect(logo).toHaveCSS('opacity', '1');
    await expect(page.locator('html')).not.toHaveClass(/fc-splash-fly/);
  });

  test('перезагрузка в той же вкладке — без заставки; запуск Mini App — с заставкой', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator(splash)).toHaveCount(0, { timeout: 10_000 });

    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.locator(splash)).toHaveCount(0); // убрана скриптом до первой отрисовки
    await expect(cards(page).first()).toBeVisible();

    // запуск Mini App — новая загрузка страницы в той же вкладке (метка «уже показывали» в sessionStorage
    // осталась); about:blank — чтобы переход не свёлся к смене одного hash без перезагрузки
    await page.goto('about:blank');
    await page.goto(`/#tgWebAppData=${encodeURIComponent(initData)}&tgWebAppVersion=8.0&tgWebAppPlatform=ios`, {
      waitUntil: 'domcontentloaded',
    });
    expect(await page.evaluate(() => sessionStorage.getItem('fc-splash'))).toBe('1');
    await expect(page.locator(splash)).toBeAttached();
    await expect(page.locator(splash)).toHaveCount(0, { timeout: 10_000 });
  });

  test('без анимаций (prefers-reduced-motion) — тоже уходит', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');
    await expect(page.locator(splash)).toHaveCount(0, { timeout: 10_000 });
    await expect(cards(page).first()).toBeVisible();
  });
});
