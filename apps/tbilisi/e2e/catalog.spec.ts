import { expect, test } from '@playwright/test';
import { cards, FIXTURE_COUNT, foreignWords, foundCount, LANGS, openCatalog, useLanguage } from './helpers';

for (const L of LANGS) {
  test.describe(`каталог — ${L.lang}`, () => {
    test.beforeEach(async ({ page }) => {
      await useLanguage(page, L.lang);
    });

    test('загружается на своём языке, без чужих письменностей', async ({ page }) => {
      await openCatalog(page);
      await expect(page.locator('html')).toHaveAttribute('lang', L.lang);
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(L.title);
      expect(await foundCount(page, L.found)).toBe(FIXTURE_COUNT);
      await expect(cards(page)).toHaveCount(24); // первая страница
      await expect(page.getByTestId('demo-badge')).toBeVisible();
      expect(await foreignWords(page, L.forbidden)).toEqual([]);

      // лист фильтров — тоже на своём языке
      await page.getByTestId('filters-button').click();
      await expect(page.getByRole('dialog')).toBeVisible();
      expect(await foreignWords(page, L.forbidden)).toEqual([]);

      // цены в лари: подпись курса с датой (в Edge нет грузинских дат в Intl — проверяем запасной путь)
      await page.getByRole('button', { name: '₾ GEL' }).click();
      await expect(page.getByTestId('fx-note')).toBeVisible();
      expect(await foreignWords(page, L.forbidden)).toEqual([]);
    });

    test('фильтр уходит в URL и обратно («назад» возвращает прежнее)', async ({ page }) => {
      await openCatalog(page);
      await page.getByTestId('chip-district').click();
      const dialog = page.getByRole('dialog');
      await expect(dialog).toBeVisible();
      const firstDistrict = dialog.locator('section').first().getByRole('button').first();
      await firstDistrict.click();
      await expect(page).toHaveURL(/[?&]district=[a-z-]+/);
      await expect(firstDistrict).toHaveAttribute('aria-pressed', 'true');
      await page.getByTestId('filters-show').click();
      await expect(dialog).toBeHidden();

      const filtered = await foundCount(page, L.found);
      expect(filtered).toBeGreaterThan(0);
      expect(filtered).toBeLessThan(FIXTURE_COUNT);
      await expect(cards(page)).toHaveCount(filtered);
      await expect(page.getByTestId('filters-button').locator('span')).toHaveText('1');

      // переключатель «без комиссии» + сортировка — тоже в URL
      await page.getByTestId('sort-select').selectOption('price_asc');
      await expect(page).toHaveURL(/sort=price_asc/);

      await page.goBack();
      await expect(page).not.toHaveURL(/sort=/);
      await page.goBack();
      await expect(page).not.toHaveURL(/district=/);
      expect(await foundCount(page, L.found)).toBe(FIXTURE_COUNT);
    });

    test('ссылка с фильтрами восстанавливает их', async ({ page }) => {
      await openCatalog(page, '#/?beds=2&nofee=1');
      await expect(page.getByTestId('chip-beds')).toContainText('2');
      await expect(page.getByTestId('filters-button').locator('span')).toHaveText('2');
      const n = await foundCount(page, L.found);
      await expect(cards(page)).toHaveCount(n);
    });

    test('квартира открывается, «назад» возвращает в каталог', async ({ page }) => {
      await openCatalog(page, '#/?sort=price_desc');
      const first = cards(page).first();
      const price = await first.getByTestId('card-price').innerText();
      await first.click();
      await expect(page).toHaveURL(/#\/listing\/\d+$/);
      await expect(page.getByTestId('listing-price')).toHaveText(price);
      await expect(page.getByTestId('listing-description')).not.toBeEmpty();
      await expect(page.getByTestId('location-chip')).toBeVisible();
      expect(await foreignWords(page, L.forbidden)).toEqual([]);

      // заявка: тот же язык
      await page.getByTestId('contact-telegram').click();
      await expect(page.getByRole('dialog')).toBeVisible();
      expect(await foreignWords(page, L.forbidden)).toEqual([]);
      await page.keyboard.press('Escape');
      await expect(page.getByRole('dialog')).toBeHidden();

      await page.getByRole('button', { name: L.back, exact: true }).click();
      await expect(page).toHaveURL(/#\/\?sort=price_desc$/);
      await expect(cards(page).first()).toBeVisible();
    });
  });
}
