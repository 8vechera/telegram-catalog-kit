import { expect, test } from '@playwright/test';
import { accentColors, cards, expectNoCyrillic, facetCounts, foundCount, openCatalog, trailingNumber } from './helpers';

test.describe('каталог: фильтры в URL', () => {
  test('десктоп: марка → URL и список, фасеты пересчитываются, «назад» возвращает', async ({ page, isMobile }) => {
    test.skip(isMobile, 'сайдбар фильтров — только на десктопе');
    await openCatalog(page);
    const total = await foundCount(page);
    expect(total).toBe(40);

    const makes = page.getByRole('group', { name: 'Make', exact: true });
    const toyota = makes.getByRole('checkbox', { name: /^TOYOTA/ });
    const toyotaCount = trailingNumber(await makes.locator('label').filter({ hasText: 'TOYOTA' }).innerText());
    expect(toyotaCount).toBeGreaterThan(0);
    expect(toyotaCount).toBeLessThan(total);
    const fuelBefore = await facetCounts(page.getByRole('group', { name: 'Engine', exact: true }));

    await toyota.check();
    await expect(page).toHaveURL(/[?&]make=TOYOTA(&|$)/);
    await expect.poll(() => foundCount(page)).toBe(toyotaCount);

    // список: только TOYOTA
    await expect(cards(page)).toHaveCount(Math.min(toyotaCount, 24));
    for (const h of await page.locator('main h2').allInnerTexts()) expect(h).toContain('TOYOTA');

    // фасет «Двигатель» (топливо) пересчитан внутри TOYOTA: сумма = найдено, и он отличается от исходного
    await expect
      .poll(async () => Object.values(await facetCounts(page.getByRole('group', { name: 'Engine', exact: true }))).reduce((a, b) => a + b, 0))
      .toBe(toyotaCount);
    const fuelAfter = await facetCounts(page.getByRole('group', { name: 'Engine', exact: true }));
    expect(fuelAfter).not.toEqual(fuelBefore);
    // зависимый фильтр «Модель» показывает только модели TOYOTA
    const models = Object.keys(await facetCounts(page.getByRole('group', { name: 'Model', exact: true })));
    expect(models.sort()).toEqual(['CAMRY', 'PRIUS', 'RAV4']);

    // «назад» в браузере — прежние фильтры
    await page.goBack();
    await expect(page).not.toHaveURL(/make=/);
    await expect.poll(() => foundCount(page)).toBe(total);
    await expect(makes.getByRole('checkbox', { name: /^TOYOTA/ })).not.toBeChecked();
    // «вперёд» — снова TOYOTA
    await page.goForward();
    await expect(page).toHaveURL(/make=TOYOTA/);
    await expect.poll(() => foundCount(page)).toBe(toyotaCount);
  });

  test('телефон: лист фильтров → марка → «Показать N» → URL и список', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'лист фильтров — на телефоне');
    await openCatalog(page);
    await page.getByRole('button', { name: /^Filters/ }).click();
    const sheet = page.getByRole('dialog', { name: 'Filters' });
    await expect(sheet).toBeVisible();
    const makes = sheet.getByRole('group', { name: 'Make', exact: true });
    const honda = makes.getByRole('checkbox', { name: /^HONDA/ });
    const hondaCount = trailingNumber(await makes.locator('label').filter({ hasText: 'HONDA' }).innerText());
    await honda.check();
    await expect(page).toHaveURL(/make=HONDA/);
    await sheet.getByRole('button', { name: new RegExp(`^Show ${String(hondaCount)} `) }).click();
    await expect(sheet).toBeHidden();
    await expect.poll(() => foundCount(page)).toBe(hondaCount);
    for (const h of await page.locator('main h2').allInnerTexts()) expect(h).toContain('HONDA');
  });

  test('телефон: переключатель вкл/выкл не сдвигает сам лист (баг 01.12)', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'лист фильтров — на телефоне');
    await openCatalog(page);
    await page.getByRole('button', { name: /^Filters/ }).click();
    const sheet = page.getByRole('dialog', { name: 'Filters' });
    await expect(sheet).toBeVisible();
    const toggle = sheet.getByRole('switch', { name: /^Run & Drive/ });
    const row = sheet.locator('label').filter({ hasText: /^Run & Drive/ }); // клик по подписи, как пальцем
    await row.click();
    await expect(toggle).toBeChecked();
    await row.click();
    await expect(toggle).not.toBeChecked();
    // раньше скрытый чекбокс растягивал <dialog>, и фокус прокручивал сам лист: шапка уезжала, внизу пустота
    expect(await sheet.evaluate((d) => d.scrollTop)).toBe(0);
    await expect(sheet.getByRole('heading', { name: 'Filters' })).toBeInViewport();
  });

  test('интерфейс на английском: нет кириллицы; штат — по коду, подписи по алфавиту', async ({ page, isMobile }) => {
    await openCatalog(page);
    // на телефоне фильтры — в листе, на десктопе — в сайдбаре
    if (isMobile) await page.getByRole('button', { name: /^Filters/ }).click();
    const scope = isMobile ? page.getByRole('dialog', { name: 'Filters' }) : page.locator('body');
    await expect(scope.getByRole('group', { name: 'Make', exact: true })).toBeVisible();
    await expectNoCyrillic(page); // карточки (штат, повреждения) + все фильтры

    const states = scope.getByRole('group', { name: 'State', exact: true });
    const names = Object.keys(await facetCounts(states));
    expect(names.length).toBeGreaterThan(3);
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)));
    await states.getByRole('checkbox', { name: new RegExp(`^${names[0] ?? '-'}`) }).check();
    await expect(page).toHaveURL(/[?&]state=[A-Z]{2}(&|$)/);
  });

  test('шапка — только логотип по центру; поиск — над фильтрами; карточка: название, под ним цена, без цвета', async ({
    page,
  }) => {
    await openCatalog(page);
    const header = page.getByRole('banner');
    await expect(header.getByRole('searchbox')).toHaveCount(0);
    const logo = await header.getByRole('link', { name: 'FoxCars — home' }).boundingBox();
    const viewport = page.viewportSize();
    expect(Math.abs((logo?.x ?? 0) + (logo?.width ?? 0) / 2 - (viewport?.width ?? 0) / 2)).toBeLessThanOrEqual(1);

    // поиск — первым под шапкой, выше сортировки (и «Filters» на телефоне)
    const search = await page.getByRole('searchbox', { name: 'Search the catalog' }).boundingBox();
    const sort = await page.getByRole('combobox', { name: 'Sort' }).boundingBox();
    expect((search?.y ?? 0) + (search?.height ?? 0)).toBeLessThanOrEqual(sort?.y ?? 0);

    // карточка: название с годом сверху, цена под ним — цветом текста, как название
    const card = cards(page).first();
    const title = card.locator('h2');
    const price = card.getByTestId('card-price');
    expect((await title.boundingBox())?.y ?? 0).toBeLessThan((await price.boundingBox())?.y ?? 0);
    const color = (l: typeof title) => l.evaluate((el) => getComputedStyle(el).color);
    expect(await color(price)).toBe(await color(title));
    // плашки (SALVAGE, «Auction …», Run&Drive) и всё прочее во всех карточках — без цветных акцентов
    expect(await accentColors(page.locator('main ul:has(a[href*="/car/"])'))).toEqual([]);
  });

  test('лист фильтров (телефон): «Show N cars» и крестик без оранжевого; фокус при открытии — на заголовке', async ({
    page,
    isMobile,
  }) => {
    test.skip(!isMobile, 'лист фильтров — только на телефоне');
    await openCatalog(page);
    await page.getByRole('button', { name: /^Filters/ }).click();
    const sheet = page.getByRole('dialog', { name: 'Filters' });
    await expect(sheet).toBeVisible();
    // не крестик: на iPhone (Safari) вокруг него по касанию рисовалась рамка фокуса
    await expect(sheet.getByRole('heading', { name: 'Filters' })).toBeFocused();
    const show = sheet.getByRole('button', { name: /^Show [\d,]+ cars?$/ });
    await expect(show).toBeVisible();
    expect(await accentColors(show)).toEqual([]);
    // с клавиатуры рамка фокуса есть, но нейтральная
    await page.keyboard.press('Tab');
    const close = sheet.getByRole('button', { name: 'Close', exact: true });
    await expect(close).toBeFocused();
    expect(await close.evaluate((el) => getComputedStyle(el).outlineStyle)).toBe('solid');
    expect(await accentColors(close)).toEqual([]);
  });

  test('логотип FoxCars → главная без фильтров (из каталога и со страницы машины)', async ({ page }) => {
    const logo = page.getByRole('link', { name: 'FoxCars — home' });
    await openCatalog(page, '#/?make=TOYOTA');
    await expect.poll(() => foundCount(page)).toBeLessThan(40);
    await logo.click();
    await expect(page).not.toHaveURL(/make=/);
    await expect.poll(() => foundCount(page)).toBe(40);

    await page.goto('/#/car/fc-1005');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await logo.click();
    await expect(page).toHaveURL(/#\/$/);
    await expect.poll(() => foundCount(page)).toBe(40);
  });

  test('повреждения по группам: «Mechanical» одной галочкой, счётчик группы = найдено', async ({ page, isMobile }) => {
    test.skip(isMobile, 'сайдбар фильтров — только на десктопе');
    await openCatalog(page);
    const damage = page.getByRole('group', { name: 'Damage', exact: true });
    const tech = damage.locator('label').filter({ hasText: /^Mechanical/ });
    const groupCount = trailingNumber(await tech.innerText());
    expect(groupCount).toBeGreaterThan(0);
    await damage.getByRole('checkbox', { name: /^Mechanical/ }).check();
    await expect(page).toHaveURL(/damage=/);
    await expect.poll(() => foundCount(page)).toBe(groupCount);
    // раскрыть группу: внутри — её варианты, все отмечены
    await damage.getByRole('button', { name: /Options: Mechanical/ }).click();
    await expect(damage.getByRole('checkbox', { name: /^Suspension/ })).toBeChecked();
    // снять одну — группа в промежуточном состоянии не отмечена целиком
    await damage.getByRole('checkbox', { name: /^Suspension/ }).uncheck();
    await expect(damage.getByRole('checkbox', { name: /^Mechanical/ })).not.toBeChecked();
  });

  test('«Ближайший аукцион»: сначала предстоящие', async ({ page }) => {
    // page=2 — все 40 фикстур на экране (прошедшие окажутся во второй половине)
    await openCatalog(page, '#/?sort=auction_asc&page=2');
    await expect(cards(page)).toHaveCount(40);
    // первая карточка — предстоящий аукцион, ни одна предстоящая не стоит после прошедшей
    const badges = await cards(page).evaluateAll((els) =>
      els.map((el) => {
        const text = el instanceof HTMLElement ? el.innerText : '';
        if (text.includes('Auction ended')) return 'past';
        return /Auction (today|[A-Z][a-z]{2} \d)/.test(text) ? 'up' : 'none';
      }),
    );
    expect(badges[0]).toBe('up');
    const firstPast = badges.indexOf('past');
    expect(firstPast).toBeGreaterThan(0);
    expect(badges.slice(firstPast).includes('up')).toBe(false);
  });

  test('«назад» со страницы машины: те же фильтры, страницы и прокрутка', async ({ page }) => {
    await openCatalog(page, '#/?sort=price_asc');
    await page.getByRole('button', { name: 'Show more' }).click();
    await expect(page).toHaveURL(/page=2/);
    await expect(cards(page)).toHaveCount(40);

    const target = cards(page).nth(33);
    await target.scrollIntoViewIfNeeded();
    const scrollBefore = await page.evaluate(() => window.scrollY);
    expect(scrollBefore).toBeGreaterThan(500);
    const href = await target.getAttribute('href');
    await target.click();
    await expect(page).toHaveURL(new RegExp(`${String(href).replace(/^.*#/, '#').replace(/[/]/g, '\\/')}$`));
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

    await page.getByRole('button', { name: 'Back to catalog' }).click();
    await expect(page).toHaveURL(/sort=price_asc/);
    await expect(page).toHaveURL(/page=2/);
    await expect(cards(page)).toHaveCount(40);
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(scrollBefore - 80);
    expect(Math.abs((await page.evaluate(() => window.scrollY)) - scrollBefore)).toBeLessThan(80);
  });
});
