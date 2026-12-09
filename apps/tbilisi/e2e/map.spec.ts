/**
 * Вид «Карта» (P2): метки и кластеры, карточка квартиры, «Искать в этой области», запасной экран, мини-карта. Подложка
 * подменена пустым стилем (helpers.mockMapStyle) — тесты не ходят в OpenFreeMap. WebGL — программный (SwiftShader).
 */
import { expect, test } from '@playwright/test';
import { cards, FIXTURE_COUNT, foundCount, LANGS, mockMapStyle, openCatalog, SAME_SPOT, useLanguage, waitForMap } from './helpers';

const EN = LANGS.find((l) => l.lang === 'en');
if (!EN) throw new Error('нет EN в LANGS');

test.beforeEach(async ({ page }) => {
  await useLanguage(page, 'en');
});

test('«Карта» из списка: метки, карточка квартиры, «назад» — карта там же', async ({ page }) => {
  await mockMapStyle(page);
  await openCatalog(page);
  await page.getByRole('button', { name: 'Map', exact: true }).click();
  await expect(page).toHaveURL(/view=map/);
  await waitForMap(page);

  // все квартиры — на карте: метки + числа в кластерах
  const total = await page.evaluate(() => {
    const pins = document.querySelectorAll('[data-testid="map-pin"]').length;
    const inClusters = [...document.querySelectorAll<HTMLElement>('[data-testid="map-cluster"]')].reduce(
      (s, c) => s + Number(c.dataset['count']),
      0,
    );
    return pins + inClusters;
  });
  expect(total).toBe(FIXTURE_COUNT);

  // приближаем, пока не появится отдельная метка: нажимаем только кластеры, которые приближение разделит
  // («… nearby, zoom in»), а не пару в одной точке (та показывает карточки)
  const splittable = page.getByRole('button', { name: /nearby, zoom in$/ });
  for (let i = 0; i < 6 && (await page.getByTestId('map-pin').count()) === 0; i++) {
    await splittable.first().click();
    await page.waitForTimeout(700);
  }
  const pin = page.getByTestId('map-pin').first();
  const id = await pin.getAttribute('data-id');
  await pin.click();
  await expect(pin).toHaveAttribute('aria-pressed', 'true');
  const card = page.getByTestId('map-card');
  await expect(card).toHaveCount(1);
  await expect(card).toHaveAttribute('data-id', id ?? '');

  await card.getByRole('link').click();
  await expect(page).toHaveURL(new RegExp(`#/listing/${id ?? ''}$`));
  await page.goBack();
  await expect(page).toHaveURL(/view=map/);
  await waitForMap(page);
  // вернулись — та же квартира выбрана, карточка на месте
  await expect(page.getByTestId('map-card')).toHaveAttribute('data-id', id ?? '');
  await expect(page.locator(`[data-testid="map-pin"][data-id="${id ?? ''}"]`)).toHaveAttribute('aria-pressed', 'true');

  await page.getByRole('button', { name: 'Close the card' }).click();
  await expect(page.getByTestId('map-card')).toHaveCount(0);
  await page.getByRole('button', { name: 'List', exact: true }).click();
  await expect(cards(page).first()).toBeVisible();
});

test('две квартиры в одной точке: кластер не приближает, а показывает обе карточки', async ({ page }) => {
  await mockMapStyle(page);
  const d = 0.0002;
  const area = `lat=${String(SAME_SPOT.lat - d)}-${String(SAME_SPOT.lat + d)}&lng=${String(SAME_SPOT.lng - d)}-${String(SAME_SPOT.lng + d)}`;
  await page.goto(`/#/?view=map&${area}`);
  await waitForMap(page);
  const cluster = page.getByTestId('map-cluster');
  await expect(cluster).toHaveCount(1);
  await expect(cluster).toHaveAttribute('data-count', '2');
  await expect(cluster).toHaveAccessibleName('2 flats at one spot, show them');
  await cluster.click();
  await expect(page.getByTestId('map-card')).toHaveCount(2);
  await expect(cluster).toHaveAttribute('aria-pressed', 'true');
});

test('«Искать в этой области»: после сдвига карты — фильтр в URL, чип и счётчик; снять — чипом', async ({ page }) => {
  await mockMapStyle(page);
  await page.goto('/#/?view=map');
  await waitForMap(page);
  await expect(page.getByTestId('search-area')).toHaveCount(0);

  // приближение клавишей (как рукой: у события есть originalEvent); кнопка появляется в конце движения (moveend).
  // Второе движение тут не делаем: нажатие посреди него — и конец движения законно покажет кнопку снова
  await page.locator('.maplibregl-canvas').focus();
  await page.keyboard.press('Equal');
  await expect(page.getByTestId('search-area')).toBeVisible();
  await page.getByTestId('search-area').click();
  await expect(page).toHaveURL(/lat=\d+(\.\d+)?-\d+(\.\d+)?/);
  await expect(page).toHaveURL(/lng=\d+(\.\d+)?-\d+(\.\d+)?/);
  await expect(page.getByTestId('search-area')).toHaveCount(0);
  await expect(page.getByTestId('area-chip')).toBeVisible();
  // широта + долгота — один фильтр
  await expect(page.getByTestId('filters-button')).toHaveAccessibleName('Filters, selected: 1');

  await page.getByRole('button', { name: 'List', exact: true }).click();
  const inArea = await foundCount(page, EN.found);
  expect(inArea).toBeLessThan(FIXTURE_COUNT);
  await expect(page.getByTestId('area-chip')).toBeVisible();
  await page.getByTestId('area-chip').click();
  await expect(page).not.toHaveURL(/lat=/);
  expect(await foundCount(page, EN.found)).toBe(FIXTURE_COUNT);
});

test('подложка не загрузилась — запасной экран, «Вернуться к списку»', async ({ page }) => {
  await mockMapStyle(page, 'fail');
  await page.goto('/#/?view=map');
  await expect(page.getByTestId('map-error')).toBeVisible();
  await expect(page.getByTestId('map-error')).toContainText("The map didn't load");
  await page.getByRole('button', { name: 'Back to the list' }).click();
  await expect(cards(page).first()).toBeVisible();
});

test('страница квартиры — мини-карта под адресом', async ({ page }) => {
  await mockMapStyle(page);
  await openCatalog(page);
  await cards(page).first().click();
  await page.getByTestId('location-chip').scrollIntoViewIfNeeded();
  await expect(page.getByTestId('mini-map')).toBeVisible();
  await expect(page.getByTestId('mini-map').locator('.maplibregl-canvas')).toBeVisible();
});
