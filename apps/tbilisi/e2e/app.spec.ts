import { expect, test } from '@playwright/test';
import { cards, openCatalog, useLanguage } from './helpers';

test('выбор языка запоминается', async ({ page }) => {
  await openCatalog(page);
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await page.getByRole('button', { name: 'Русский' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Аренда квартир');
  await expect(page.locator('html')).toHaveAttribute('lang', 'ru');
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Аренда квартир');
  await page.getByRole('button', { name: 'ქართული' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('ბინები ქირით');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('lang', 'ka');
  expect(await page.evaluate(() => localStorage.getItem('tbilisi.lang'))).toBe('ka');
});

test('заявка вне Telegram: формы нет — «Open in Telegram» ведёт в бота сразу на эту квартиру', async ({ page }) => {
  // заявку принимает только Mini App (подпись Telegram); сама форма — e2e/telegram.spec.ts
  await page.context().route('https://t.me/**', (route) => route.fulfill({ contentType: 'text/plain', body: 'ok' }));
  await useLanguage(page, 'en');
  await openCatalog(page);
  await cards(page).first().click();
  await expect(page).toHaveURL(/#\/listing\/\d+$/);
  const id = /listing\/(\d+)$/.exec(page.url())?.[1] ?? '';
  await page.getByTestId('contact-whatsapp').click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: 'Viewing request' })).toBeVisible();
  await expect(dialog).toContainText(`Listing #${id}`);
  await expect(dialog).toContainText('Requests are sent from Telegram');
  await expect(page.getByTestId('request-contact')).toHaveCount(0);
  const popup = page.waitForEvent('popup');
  await page.getByTestId('request-open-telegram').click();
  expect((await popup).url()).toBe(`https://t.me/e2e_demo_bot?startapp=${id}`);
});

test('тёмная тема — по системной (вне Telegram)', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await openCatalog(page);
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  expect(bg).toBe('rgb(14, 14, 16)');
  await page.emulateMedia({ colorScheme: 'light' });
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
});

test('startapp=<номер> открывает квартиру', async ({ page }) => {
  await useLanguage(page, 'en');
  await page.goto('/?startapp=3110#/');
  await expect(page).toHaveURL(/#\/listing\/3110$/);
  await expect(page.getByText('Listing #3110').first()).toBeVisible();
});

test('нет такой квартиры — понятная страница', async ({ page }) => {
  await useLanguage(page, 'en');
  await page.goto('/#/listing/999999');
  await expect(page.getByTestId('listing-not-found')).toBeVisible();
});

test('демо закрыто от поисковиков', async ({ page, request }) => {
  await page.goto('/');
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex, nofollow');
  const robots = await request.get('/robots.txt');
  expect(await robots.text()).toMatch(/User-agent: \*\s+Disallow: \//);
});
