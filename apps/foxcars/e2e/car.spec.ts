import { expect, test, type Page } from '@playwright/test';
import { createFixtureCars } from '../src/data/fixtures';
import { accentColors, cards, expectNoCyrillic, galleryCounter, lightboxCounter, openCatalog } from './helpers';

/** Открыть первую машину из каталога; вернуть число фото. */
async function openFirstCar(page: Page): Promise<number> {
  await openCatalog(page);
  const title = (await cards(page).first().locator('h2').innerText()).trim();
  await cards(page).first().click();
  await expect(page).toHaveURL(/#\/car\/fc-\d+$/);
  // первая волна тестов (2 проекта × 7 потоков на один preview-сервер) грузит чанк страницы машины долго
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(title, { timeout: 20_000 });
  const counter = await galleryCounter(page).innerText();
  const total = Number(/\/\s*(\d+)/.exec(counter)?.[1]);
  expect(counter).toMatch(/^1 \/ \d+$/);
  expect(total).toBeGreaterThanOrEqual(3);
  return total;
}

/** Следующий кадр карусели: на десктопе — стрелкой, на телефоне — свайпом (прокрутка трека). */
async function nextSlide(page: Page, isMobile: boolean): Promise<void> {
  if (isMobile) {
    await page.getByTestId('gallery-track').evaluate((el) => {
      el.scrollBy({ left: el.clientWidth, behavior: 'instant' });
    });
  } else {
    await page.getByTestId('gallery-track').hover();
    await page.getByRole('button', { name: 'Next photo' }).first().click();
  }
}

test.describe('страница машины', () => {
  test('галерея листается, лайтбокс открывается и закрывается (крестик, Esc)', async ({ page, isMobile }) => {
    const total = await openFirstCar(page);
    await expect(page.getByText('Auction price (Buy Now). Fees and shipping are extra.')).toBeVisible();

    await nextSlide(page, isMobile);
    await expect(galleryCounter(page)).toHaveText(`2 / ${String(total)}`);

    // тап по кадру → полноэкранный просмотр на том же кадре
    await page.getByRole('button', { name: new RegExp(`^Open photo 2 of ${String(total)}`) }).click();
    const lightbox = page.getByTestId('lightbox');
    await expect(lightbox).toBeVisible();
    await expect(lightboxCounter(page)).toHaveText(`2 / ${String(total)}`);
    // прокрутка страницы под лайтбоксом заблокирована
    expect(await page.evaluate(() => document.documentElement.style.overflow)).toBe('hidden');

    await page.keyboard.press('ArrowRight');
    await expect(lightboxCounter(page)).toHaveText(`3 / ${String(total)}`);

    await lightbox.getByRole('button', { name: 'Close' }).click();
    await expect(lightbox).toBeHidden();
    // карусель встала на тот кадр, что смотрели
    await expect(galleryCounter(page)).toHaveText(`3 / ${String(total)}`);
    expect(await page.evaluate(() => document.documentElement.style.overflow)).toBe('');

    await page.getByRole('button', { name: new RegExp(`^Open photo 3 of`) }).click();
    await expect(lightbox).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(lightbox).toBeHidden();
    // страница машины на месте (Esc не увёл назад)
    await expect(page).toHaveURL(/#\/car\/fc-\d+$/);
  });

  test('характеристики группами, null-поля скрыты, VIN копируется', async ({ page }) => {
    await openFirstCar(page);
    for (const group of ['Overview', 'Powertrain', 'Condition', 'Auction', 'VIN']) {
      await expect(page.getByRole('heading', { level: 2, name: group, exact: true })).toBeVisible();
    }
    // пробег — в милях и км
    await expect(page.getByText(/\d mi · [\d,]+ km/).first()).toBeVisible();
    // ни одной пустой строки характеристик
    const values = await page.locator('dl dd').allInnerTexts();
    for (const v of values) expect(v.trim()).not.toBe('');

    await page.getByRole('button', { name: 'Copy VIN' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'VIN copied' })).toBeVisible();
  });

  test('в объявлении нет цветных акцентов: цена, плашки, повреждения, кнопки (решено на ревью 02.12)', async ({ page }) => {
    // лот с повреждениями, документом и датой аукциона — все виды плашек
    const car = createFixtureCars(new Date()).find(
      (c) => c.damage.length > 0 && c.title_type !== null && c.auction_date !== null && c.run_drive === 'runs_drives',
    );
    if (!car) throw new Error('в фикстурах нет подходящего лота');
    await page.goto(`/#/car/${car.id}`);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    const price = page.getByTestId('car-price');
    const color = (l: typeof price) => l.evaluate((el) => getComputedStyle(el).color);
    expect(await color(price)).toBe(await color(page.getByRole('heading', { level: 1 })));
    expect(await accentColors(page.locator('main'))).toEqual([]);

    await page.getByRole('button', { name: 'Contact a manager' }).click();
    const sheet = page.getByRole('dialog', { name: /^Inquiry about/ });
    await expect(sheet).toBeVisible();
    expect(await accentColors(sheet)).toEqual([]);
  });

  test('«Связаться с менеджером» → лист заявки с текстом и ссылкой «Написать менеджеру»', async ({ page }) => {
    // window.open перехватываем: ссылку проверяем, в Telegram не ходим
    await page.addInitScript(() => {
      const w = window as unknown as { __opened: string[] };
      w.__opened = [];
      window.open = (url?: string | URL) => {
        w.__opened.push(String(url));
        return null;
      };
    });
    await openFirstCar(page);
    const heading = (await page.getByRole('heading', { level: 1 }).innerText()).trim();
    const vin = (await page.getByTestId('vin').innerText()).trim();

    // «Хочу эту машину» (липкая панель / MainButton) убрана 01.12 — одна кнопка под «Поделиться»
    await page.getByRole('button', { name: 'Contact a manager' }).click();
    const sheet = page.getByRole('dialog', { name: `Inquiry about ${heading}` });
    await expect(sheet).toBeVisible();
    await expect(sheet.getByText(/This is a demo/)).toBeVisible();
    await expectNoCyrillic(page);

    const message = await sheet.getByTestId('lead-message').innerText();
    expect(message).toContain(heading);
    expect(message).toContain(`VIN: ${vin}`);
    expect(message).toMatch(/Buy Now price: \$[\d,]+|Price: on request/);
    expect(message).toMatch(/Lot: http/);

    await sheet.getByRole('button', { name: 'Message a manager' }).click();
    const opened = await page.evaluate(() => (window as unknown as { __opened: string[] }).__opened);
    expect(opened).toHaveLength(1);
    const url = new URL(opened[0] ?? '');
    expect(`${url.origin}${url.pathname}`).toBe('https://t.me/demo_manager_e2e');
    expect(url.searchParams.get('text')).toBe(message);

    await sheet.getByRole('button', { name: 'Close', exact: true }).click();
    await expect(sheet).toBeHidden();
  });

  test('лот по-английски: пометка к документу, повреждения, штат; текста поста (по-русски) нет', async ({ page }) => {
    // фикстуры детерминированы (сид) — те же, что показывает приложение
    const car = createFixtureCars(new Date()).find((c) => c.title_note !== null && c.state_code !== null);
    if (!car) throw new Error('в фикстурах нет лота с пометкой к документу');
    await page.goto(`/#/car/${car.id}`);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.getByText(/^Title brand: /)).toBeVisible();
    await expect(page.getByText(`(${car.state_code ?? ''})`)).toBeVisible(); // «Texas (TX)»
    await expect(page.getByText('Listing text')).toHaveCount(0);
    await expectNoCyrillic(page);

    // лот, где разбор не узнал код штата: название всё равно по-английски (код — по названию из базы)
    const noCode = createFixtureCars(new Date()).find((c) => c.state_code === null && c.state !== null);
    if (!noCode) throw new Error('в фикстурах нет лота без кода штата');
    await page.goto(`/#/car/${noCode.id}`);
    await expect(page.getByText('Puerto Rico').first()).toBeVisible();
    await expectNoCyrillic(page);
  });

  test('несуществующий лот → «Lot not found» и ссылка в каталог', async ({ page }) => {
    await page.goto('/#/car/fc-999999');
    await expect(page.getByRole('heading', { level: 1, name: 'Lot not found' })).toBeVisible();
    await expect(page).toHaveTitle(/Lot not found/);
    await page.getByRole('link', { name: 'Go to catalog' }).click();
    await expect(page).toHaveURL(/#\/$/);
    await expect(cards(page).first()).toBeVisible();
  });

  test('прямая ссылка на машину: «назад» ведёт в каталог', async ({ page }) => {
    await page.goto('/#/car/fc-1005');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await page.getByRole('button', { name: 'Back to catalog' }).click();
    await expect(page).toHaveURL(/#\/$/);
    await expect(cards(page).first()).toBeVisible();
  });
});
