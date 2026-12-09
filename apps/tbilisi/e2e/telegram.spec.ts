/**
 * P3: заявка из Mini App уходит в функцию tbilisi-lead (её ответ подменён); SDK настоящий, клиент Telegram —
 * поддельный (helpers.fakeTelegramClient: видно, что приложение отправило в Telegram). Вне Telegram заявка ведёт в
 * бота — app.spec.ts.
 */
import { expect, test, type Page, type Route } from '@playwright/test';
import { cards, fakeTelegramClient, posted, TG_INIT_DATA, tgLaunchUrl, useLanguage } from './helpers';

const LEAD = '**/__e2e/lead';

test.beforeEach(async ({ page }) => {
  await useLanguage(page, 'en');
});

/** Mini App → первая квартира → лист заявки; номер квартиры — из адреса. */
async function openRequest(page: Page): Promise<number> {
  await page.goto(tgLaunchUrl());
  await expect(page.locator('html')).toHaveClass(/in-telegram/);
  await cards(page).first().click();
  await expect(page).toHaveURL(/#\/listing\/\d+$/);
  const id = Number(/listing\/(\d+)$/.exec(page.url())?.[1]);
  await page.getByTestId('contact-whatsapp').click();
  await expect(page.getByRole('dialog').getByRole('heading', { name: 'Viewing request' })).toBeVisible();
  return id;
}

/** Ответ «функции» — по очереди из списка (последний — на все следующие); тела запросов — в `bodies`. */
async function mockLead(page: Page, statuses: number[], bodies: unknown[], hold?: Promise<void>): Promise<void> {
  let n = 0;
  await page.route(LEAD, async (route: Route) => {
    bodies.push(route.request().postDataJSON());
    const status = statuses[Math.min(n, statuses.length - 1)] ?? 200;
    n += 1;
    if (hold) await hold;
    await route.fulfill({ status, json: status === 200 ? { ok: true } : { error: 'x' } });
  });
}

const haptics = async (page: Page) =>
  (await posted(page))
    .filter((e) => e.type === 'web_app_trigger_haptic_feedback')
    .map((e) => (e.data as { notification_type?: string }).notification_type)
    .filter(Boolean);

test.describe('заявка из Mini App', () => {
  test('контакт: @username из Telegram, WhatsApp — только телефон; заявка уходит с подписью Telegram', async ({ page }) => {
    await fakeTelegramClient(page);
    const bodies: unknown[] = [];
    let release = () => {};
    const hold = new Promise<void>((resolve) => {
      release = resolve;
    });
    await mockLead(page, [200], bodies, hold);
    const id = await openRequest(page);
    const dialog = page.getByRole('dialog');
    const contact = page.getByTestId('request-contact');

    // человек видит, что риелтору уйдёт его профиль и сколько хранится заявка
    await expect(page.getByTestId('request-privacy')).toHaveText(
      'The agent sees your Telegram name and profile; the request is kept for 90 days',
    );
    // контакт по умолчанию — username из Telegram; для ответа в WhatsApp он не годится
    await expect(contact).toHaveValue('@e2e_user');
    await page.getByTestId('request-whatsapp').click();
    await expect(dialog.getByRole('alert')).toHaveText('A reply in WhatsApp needs a phone number');
    await expect(contact).toBeFocused();
    await contact.fill('');
    await expect(dialog.getByRole('alert')).toHaveText('Enter a phone number or a Telegram @username');
    await contact.fill('+995 555 12-34-56');
    await expect(dialog.getByRole('alert')).toBeHidden();
    expect(bodies).toEqual([]); // с ошибками в форме — ни одного запроса

    // пока заявка уходит — обе кнопки заблокированы
    await page.getByTestId('request-whatsapp').click();
    await expect(page.getByTestId('request-whatsapp')).toHaveText('Sending…');
    await expect(page.getByTestId('request-whatsapp')).toBeDisabled();
    await expect(page.getByTestId('request-telegram')).toBeDisabled();
    release();

    await expect(dialog).toBeHidden();
    await expect(page.getByRole('status').filter({ hasText: 'Request sent' })).toHaveText(
      'Request sent — the realtor will reply in WhatsApp',
    );
    expect(bodies).toEqual([
      {
        initData: TG_INIT_DATA,
        listingId: id,
        contact: '+995555123456',
        replyVia: 'whatsapp',
        comment: expect.stringMatching(new RegExp(`^Hello! I'm interested in flat #${String(id)}, `)) as unknown,
        moveIn: '',
        lang: 'en',
      },
    ]);
    expect(await haptics(page)).toEqual(['success']);
  });

  test('лимит (429) — ошибка в форме, форма остаётся; повтор уходит', async ({ page }) => {
    await fakeTelegramClient(page);
    const bodies: unknown[] = [];
    await mockLead(page, [429, 200], bodies);
    await openRequest(page);
    const dialog = page.getByRole('dialog');

    await page.getByTestId('request-telegram').click();
    await expect(page.getByTestId('request-error')).toHaveText('Too many requests in a row — try again in a few minutes');
    await expect(dialog).toBeVisible();
    await expect(page.getByTestId('request-telegram')).toBeEnabled();
    expect(await haptics(page)).toEqual(['error']);

    await page.getByTestId('request-telegram').click();
    await expect(dialog).toBeHidden();
    await expect(page.getByRole('status').filter({ hasText: 'Request sent' })).toHaveText(
      'Request sent — the realtor will reply in Telegram',
    );
    expect(bodies).toHaveLength(2);
    expect(bodies[1]).toMatchObject({ contact: '@e2e_user', replyVia: 'telegram' });
  });

  test('подпись устарела (401) и сеть — понятные ошибки', async ({ page }) => {
    await fakeTelegramClient(page);
    await mockLead(page, [401], []);
    await openRequest(page);
    await page.getByTestId('request-telegram').click();
    await expect(page.getByTestId('request-error')).toHaveText(
      'The Telegram session has expired — close the catalog and open it again',
    );

    await page.unroute(LEAD);
    await page.route(LEAD, (route) => route.abort('internetdisconnected'));
    await page.getByTestId('request-telegram').click();
    await expect(page.getByTestId('request-error')).toHaveText("Couldn't send — check your connection and try again");
    await expect(page.getByRole('dialog')).toBeVisible();
  });
});
