/**
 * Выкладка бота и заявок Тбилиси (P3) — две Edge Functions в Supabase (песочница) + вебхук Telegram:
 *  - tbilisi-bot  — /start: приветствие на языке человека и кнопка каталога (supabase/functions/tbilisi-bot);
 *  - tbilisi-lead — заявка из Mini App → чат риелтора (supabase/functions/tbilisi-lead).
 * Работает круглосуточно, компьютер не нужен.
 *
 * Запуск: `npm run deploy:bot -w @catalog-kit/tbilisi`. Нужно в ~/.secrets/tbilisi.env (или файл из TBILISI_SECRETS):
 *   BOT_TOKEN, SUPABASE_ACCESS_TOKEN (личный токен Supabase — выкладка функций и их секретов), SUPABASE_URL,
 *   SUPABASE_PUBLISHABLE_KEY, SUPABASE_SECRET_KEY;
 *   LEADS_CHAT_ID — куда слать заявки (в них контакты клиентов). Пусто — скрипт показывает, кто писал боту /start
 *   (пока вебхука нет, сообщения лежат в getUpdates), и останавливается: id вписывает человек. Сам не выбирает —
 *   /start мог прислать кто угодно (решено на ревью безопасности 09.12).
 * Ничего секретного не печатает. Секреты функций Supabase общие на весь проект (рядом бот FoxCars со своими
 * WEBHOOK_SECRET и CATALOG_URL) → здесь только имена TBILISI_*. Повторный запуск безопасен (новый секрет вебхука).
 *
 * Шаги: бот (getMe) → чат заявок → секреты функций (Management API) → выкладка двух функций (Supabase CLI, без
 * Docker) → setWebhook → кнопка меню → проверка: бот (чужой — 401, /start — ответ с кнопкой каталога), заявки
 * (чужой сайт — 403, preflight демо — 204, без подписи — 401, подписанная тестовая заявка — 200 и сообщение в чат
 * заявок; её строку из базы потом удаляем).
 */
import { execSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { signInitData } from '../supabase/functions/_shared/init-data.ts';
import { BOT_FUNCTION, DEMO_ORIGIN, DEMO_URL, functionUrl, LEAD_FUNCTION, secretsFile } from './site.ts';

/** Версия Supabase CLI (npx) — та же, что у FoxCars (проверена 02.12.2026). */
const SUPABASE_CLI = 'supabase@3.2.0';
const appDir = resolve(import.meta.dirname, '..');
const file = secretsFile();
if (!existsSync(file)) throw new Error(`нет ${file}`);

function secret(name: string): string {
  const line = readFileSync(file, 'utf8')
    .split(/\r?\n/)
    .find((l) => l.trim().startsWith(`${name}=`));
  return (line?.slice(line.indexOf('=') + 1).trim() ?? '').replace(/^(['"])(.*)\1$/, '$2');
}

const botToken = secret('BOT_TOKEN');
const accessToken = secret('SUPABASE_ACCESS_TOKEN');
const supabaseUrl = secret('SUPABASE_URL').replace(/\/+$/, '');
const publishableKey = secret('SUPABASE_PUBLISHABLE_KEY');
const secretKey = secret('SUPABASE_SECRET_KEY');
const missing = [
  !/^\d+:[\w-]{30,}$/.test(botToken) && 'BOT_TOKEN (токен из @BotFather, вида 123456:ABC…)',
  !/^sbp_[\w-]{20,}$/.test(accessToken) && 'SUPABASE_ACCESS_TOKEN (sbp_…, supabase.com/dashboard/account/tokens)',
  !/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(supabaseUrl) && 'SUPABASE_URL',
  !publishableKey.startsWith('sb_publishable_') && 'SUPABASE_PUBLISHABLE_KEY',
  !secretKey.startsWith('sb_secret_') && 'SUPABASE_SECRET_KEY',
].filter(Boolean);
if (missing.length > 0) {
  console.error(`Стоп: в ${file} не заполнено:\n- ${missing.join('\n- ')}`);
  process.exit(1);
}
const ref = new URL(supabaseUrl).hostname.split('.')[0] ?? '';
const botUrl = functionUrl(supabaseUrl, BOT_FUNCTION);
const leadUrl = functionUrl(supabaseUrl, LEAD_FUNCTION);

async function tg<T>(method: string, body: Record<string, unknown> = {}): Promise<T> {
  const res = await fetch(`https://api.telegram.org/bot${botToken}/${method}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = (await res.json()) as { ok: boolean; result?: T; description?: string };
  if (!data.ok) throw new Error(`Telegram ${method}: ${data.description ?? String(res.status)}`);
  return data.result as T;
}

const sleep = (ms: number) =>
  new Promise((r) => {
    setTimeout(r, ms);
  });

// 1. Бот
const me = await tg<{ username: string }>('getMe');
console.log(`Бот: @${me.username}`);

// 2. Чат заявок: только из файла. Пусто — подсказка, кто писал /start (пока вебхука нет), и стоп
const chatId = secret('LEADS_CHAT_ID');
if (!/^-?\d{1,20}$/.test(chatId)) {
  const hook = await tg<{ url: string }>('getWebhookInfo');
  if (hook.url) {
    console.error('Стоп: LEADS_CHAT_ID пуст, а вебхук уже стоит (getUpdates не работает) — впишите LEADS_CHAT_ID в файл секретов.');
    process.exit(1);
  }
  interface Update {
    message?: { chat: { id: number; type: string }; from?: { first_name?: string; username?: string }; text?: string };
  }
  const updates = await tg<Update[]>('getUpdates', { allowed_updates: ['message'] });
  const senders = new Map<number, string>();
  for (const m of updates.map((u) => u.message)) {
    if (m?.chat.type !== 'private' || !/^\/start\b/.test(m.text ?? '')) continue;
    const who = [m.from?.first_name, m.from?.username ? `@${m.from.username}` : null].filter(Boolean).join(' ');
    senders.set(m.chat.id, who || 'без имени');
  }
  console.error(`Стоп: LEADS_CHAT_ID не задан. Впишите в ${file} строку LEADS_CHAT_ID=<id> — id своей лички с ботом.`);
  console.error(
    senders.size > 0
      ? `Писали @${me.username} /start (проверьте, что это вы):\n${[...senders].map(([id, who]) => `  ${String(id)}  ${who}`).join('\n')}`
      : `Никто не писал @${me.username} /start — напишите боту /start и запустите снова, id появится здесь.`,
  );
  process.exit(1);
}
console.log('Заявки → чат из LEADS_CHAT_ID');

// 3. Секреты функций (Management API; значения в аргументы процессов не попадают). Только TBILISI_*!
const webhookSecret = randomBytes(32).toString('hex');
const sec = await fetch(`https://api.supabase.com/v1/projects/${ref}/secrets`, {
  method: 'POST',
  headers: { authorization: `Bearer ${accessToken}`, 'content-type': 'application/json' },
  body: JSON.stringify([
    { name: 'TBILISI_BOT_TOKEN', value: botToken },
    { name: 'TBILISI_WEBHOOK_SECRET', value: webhookSecret },
    { name: 'TBILISI_LEADS_CHAT_ID', value: chatId },
    { name: 'TBILISI_ALLOWED_ORIGINS', value: DEMO_ORIGIN },
    { name: 'TBILISI_CATALOG_URL', value: DEMO_URL },
    { name: 'TBILISI_BOT_USERNAME', value: me.username },
  ]),
});
if (!sec.ok) throw new Error(`Supabase: секреты функций — ${String(sec.status)} ${await sec.text()}`);
console.log('Секреты функций TBILISI_* записаны');

// 4. Функции: сборка на стороне Supabase (без Docker), без проверки JWT — у бота секрет вебхука, у заявок подпись
//    Telegram (initData)
const npx = process.platform === 'win32' ? 'npx.cmd' : 'npx';
for (const fn of [LEAD_FUNCTION, BOT_FUNCTION]) {
  console.log(`Выкладка функции ${fn} (${SUPABASE_CLI})…`);
  execSync(`${npx} --yes ${SUPABASE_CLI} functions deploy ${fn} --remote=${ref} --no-verify-jwt --use-api --yes --workdir "${appDir}"`, {
    cwd: appDir,
    stdio: ['ignore', 'inherit', 'inherit'],
    env: { ...process.env, SUPABASE_ACCESS_TOKEN: accessToken },
  });
}

// 5. Вебхук: только сообщения; накопившиеся /start (в т.ч. тот, по которому нашли чат) — не отвечать
await tg('setWebhook', { url: botUrl, secret_token: webhookSecret, allowed_updates: ['message'], drop_pending_updates: true });
console.log(`Вебхук → ${botUrl}`);

// 6. Кнопка меню у поля ввода — каталог
const menu = await tg<{ type: string; text?: string; web_app?: { url: string } }>('getChatMenuButton');
if (menu.type === 'web_app' && menu.web_app?.url === DEMO_URL) {
  console.log(`Кнопка меню уже есть: «${menu.text ?? ''}»`);
} else {
  await tg('setChatMenuButton', { menu_button: { type: 'web_app', text: 'Catalog', web_app: { url: DEMO_URL } } });
  console.log(`Кнопка меню: «Catalog» → ${DEMO_URL}`);
}

// 7. Проверка живых функций (первые секунды после выкладки может отвечать старая версия / 404 — ждём)
const startUpdate = {
  update_id: 1,
  message: { message_id: 1, chat: { id: 1, type: 'private' }, from: { id: 1, language_code: 'ru' }, text: '/start' },
};
const callBot = (secretHeader: string | null) =>
  fetch(botUrl, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(secretHeader ? { 'x-telegram-bot-api-secret-token': secretHeader } : {}) },
    body: JSON.stringify(startUpdate),
  });
const lead = (body: unknown, origin: string | null = DEMO_ORIGIN, method = 'POST', extra: Record<string, string> = {}) =>
  fetch(leadUrl, {
    method,
    headers: { 'content-type': 'application/json', ...(origin ? { origin } : {}), ...extra },
    ...(method === 'POST' ? { body: JSON.stringify(body) } : {}),
  });

interface BotReply {
  method?: string;
  reply_markup?: { inline_keyboard?: { web_app?: { url?: string } }[][] };
}
let botOk = false;
let leadOk = false;
for (let i = 0; i < 12 && !(botOk && leadOk); i++) {
  if (i > 0) await sleep(5000);
  const [stranger, real] = await Promise.all([callBot(null), callBot(webhookSecret)]);
  const reply = real.ok ? ((await real.json().catch(() => null)) as BotReply | null) : null;
  botOk =
    stranger.status === 401 && reply?.method === 'sendMessage' && reply.reply_markup?.inline_keyboard?.[0]?.[0]?.web_app?.url === DEMO_URL;
  const [foreign, preflight, unsigned] = await Promise.all([
    lead({}, 'https://example.com'),
    lead(null, DEMO_ORIGIN, 'OPTIONS', { 'access-control-request-method': 'POST', 'access-control-request-headers': 'content-type' }),
    lead({ listingId: 1, contact: '+0000000', replyVia: 'telegram' }),
  ]);
  leadOk =
    foreign.status === 403 &&
    preflight.status === 204 &&
    preflight.headers.get('access-control-allow-origin') === DEMO_ORIGIN &&
    unsigned.status === 401;
}
if (!botOk || !leadOk) {
  const info = await tg<{ url: string; last_error_message?: string }>('getWebhookInfo');
  console.error(
    `Стоп: ${botOk ? '' : 'бот не ответил как надо; '}${leadOk ? '' : 'функция заявок не ответила как надо; '}вебхук: ${info.url || 'нет'}${info.last_error_message ? `, ошибка: ${info.last_error_message}` : ''}`,
  );
  process.exit(1);
}
console.log('Бот: чужие запросы — 401, /start — ответ с кнопкой каталога');
console.log('Заявки: чужой сайт — 403, demo-сайт — CORS ок, без подписи Telegram — 401');

// 8. Подписанная тестовая заявка → сообщение в чат заявок. От имени владельца чата (бот его знает — ссылка на клиента
//    в сообщении работает); контакт — заведомо ненастоящий телефон без кнопки «Написать»; строку потом удаляем.
const listings = await fetch(`${supabaseUrl}/rest/v1/listings?select=id&status=eq.published&order=id&limit=1`, {
  headers: { apikey: publishableKey },
});
const listingId = ((await listings.json()) as { id: number }[])[0]?.id;
if (listingId === undefined) throw new Error('нет опубликованных квартир для тестовой заявки');
const testUserId = Number(chatId) > 0 ? Number(chatId) : 1;
const testContact = '+0000000';
const initData = await signInitData(
  { auth_date: String(Math.floor(Date.now() / 1000)), query_id: 'deploy-check', user: JSON.stringify({ id: testUserId, first_name: 'Проверка выкладки' }) },
  botToken,
);
const t0 = Date.now();
const sent = await lead({
  initData,
  listingId,
  contact: testContact,
  replyVia: 'telegram',
  comment: 'Тестовая заявка: проверка после выкладки, отвечать не нужно.',
  moveIn: '',
  lang: 'ru',
});
const ms = Date.now() - t0;
const cleanup = await fetch(
  `${supabaseUrl}/rest/v1/tbilisi_leads?tg_user_id=eq.${String(testUserId)}&contact=eq.${encodeURIComponent(testContact)}`,
  { method: 'DELETE', headers: { apikey: secretKey } },
);
if (sent.status !== 200) {
  console.error(`Стоп: тестовая заявка — ${String(sent.status)} ${await sent.text()}`);
  process.exit(1);
}
console.log(`Тестовая заявка: 200 за ${String(ms)} мс — сообщение в чате заявок${cleanup.ok ? ', строка удалена' : ` (строку удалить не вышло: ${String(cleanup.status)})`}`);
console.log(`Готово: @${me.username} отвечает на /start, заявки из ${DEMO_URL} уходят в чат.`);
