/**
 * Выкладка бота FoxCars (демо): Edge Function «foxcars-bot» в Supabase + вебхук Telegram на неё.
 * Бот на /start присылает приветствие, кнопку каталога (Mini App) и пометку «тестовая версия, данные неактуальны»
 * (логика — supabase/functions/foxcars-bot/bot.ts). Работает круглосуточно, компьютер не нужен.
 *
 * Запуск: `npm run deploy:bot -w @catalog-kit/foxcars`. Нужно в ~/.secrets/foxcars.env (файл секретов: FOXCARS_SECRETS):
 *   BOT_TOKEN              — токен бота, в котором открывается Mini App (@BotFather → /mybots → бот → API Token);
 *   SUPABASE_ACCESS_TOKEN  — личный токен Supabase (supabase.com/dashboard/account/tokens) — для выкладки функции;
 *   SUPABASE_URL           — уже есть (P2).
 * Ничего секретного не печатает. Токен бота в Supabase НЕ уходит: функция отвечает прямо в ответе на вебхук,
 * ей нужен только секрет вебхука (новый при каждой выкладке).
 *
 * Шаги: проверка бота (getMe) → секрет вебхука в секреты функции (Management API) → выкладка функции (Supabase CLI,
 * без Docker) → setWebhook → кнопка меню «Catalog», если её нет → проверка: чужой запрос — 401, /start — ответ.
 */
import { execSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { DEFAULT_CATALOG_URL } from '../supabase/functions/foxcars-bot/bot.ts';

const FUNCTION = 'foxcars-bot';
/** Версия Supabase CLI (npx): проверенная, не моложе двух недель на момент выбора (02.12.2026). */
const SUPABASE_CLI = 'supabase@3.2.0';
const appDir = resolve(import.meta.dirname, '..');

function readSecrets(): (name: string) => string {
  const file = process.env['FOXCARS_SECRETS'] ?? join(homedir(), '.secrets', 'foxcars.env');
  if (!existsSync(file)) throw new Error(`нет ${file}`);
  const lines = readFileSync(file, 'utf8').split(/\r?\n/);
  return (name) => {
    const line = lines.find((l) => l.trim().startsWith(`${name}=`));
    return (line?.slice(line.indexOf('=') + 1).trim() ?? '').replace(/^(['"])(.*)\1$/, '$2');
  };
}

const secret = readSecrets();
// LEAD_BOT_TOKEN — старое имя строки в шаблоне (P3 «бот для заявок» — тот же бот)
const botToken = secret('BOT_TOKEN') || secret('LEAD_BOT_TOKEN');
const accessToken = secret('SUPABASE_ACCESS_TOKEN');
const supabaseUrl = secret('SUPABASE_URL').replace(/\/+$/, '');
const missing = [
  !/^\d+:[\w-]{30,}$/.test(botToken) && 'BOT_TOKEN (токен из @BotFather, вида 123456:ABC…)',
  !/^sbp_[\w-]{20,}$/.test(accessToken) &&'SUPABASE_ACCESS_TOKEN (sbp_…, supabase.com/dashboard/account/tokens)',
  !/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(supabaseUrl) && 'SUPABASE_URL',
].filter(Boolean);
if (missing.length > 0) {
  console.error(`Стоп: в файле секретов не заполнено:\n- ${missing.join('\n- ')}`);
  process.exit(1);
}
const ref = new URL(supabaseUrl).hostname.split('.')[0] ?? '';
const functionUrl = `${supabaseUrl}/functions/v1/${FUNCTION}`;

async function tg<T>(method: string, body: Record<string, unknown> = {}): Promise<T> {
  const res = await fetch(`https://api.telegram.org/bot${botToken}/${method}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = (await res.json()) as { ok: boolean; result?: T; description?: string };
  if (!data.ok) throw new Error(`Telegram ${method}: ${data.description ?? res.status}`);
  return data.result as T;
}

// 1. Бот
const me = await tg<{ username: string }>('getMe');
console.log(`Бот: @${me.username}`);

// 2. Секрет вебхука → секреты функции (Management API; значение в аргументы процессов не попадает)
const webhookSecret = randomBytes(32).toString('hex');
const sec = await fetch(`https://api.supabase.com/v1/projects/${ref}/secrets`, {
  method: 'POST',
  headers: { authorization: `Bearer ${accessToken}`, 'content-type': 'application/json' },
  body: JSON.stringify([
    { name: 'WEBHOOK_SECRET', value: webhookSecret },
    { name: 'CATALOG_URL', value: DEFAULT_CATALOG_URL },
  ]),
});
if (!sec.ok) throw new Error(`Supabase: секреты функции — ${String(sec.status)} ${await sec.text()}`);
console.log('Секрет вебхука записан в секреты функции');

// 3. Функция: сборка на стороне Supabase (без Docker), без проверки JWT (Telegram его не шлёт — проверяем секрет)
console.log(`Выкладка функции ${FUNCTION} (${SUPABASE_CLI})…`);
const npx = process.platform === 'win32' ? 'npx.cmd' : 'npx';
execSync(
  `${npx} --yes ${SUPABASE_CLI} functions deploy ${FUNCTION} --remote=${ref} --no-verify-jwt --use-api --yes --workdir "${appDir}"`,
  { cwd: appDir, stdio: ['ignore', 'inherit', 'inherit'], env: { ...process.env, SUPABASE_ACCESS_TOKEN: accessToken } },
);

// 4. Вебхук: только сообщения; старые накопившиеся /start — не отвечать
await tg('setWebhook', {
  url: functionUrl,
  secret_token: webhookSecret,
  allowed_updates: ['message'],
  drop_pending_updates: true,
});
console.log(`Вебхук → ${functionUrl}`);

// 5. Кнопка меню у поля ввода — каталог (если в @BotFather её не настроили)
const menu = await tg<{ type: string; text?: string }>('getChatMenuButton');
if (menu.type === 'web_app') {
  console.log(`Кнопка меню уже есть: «${menu.text ?? ''}»`);
} else {
  await tg('setChatMenuButton', { menu_button: { type: 'web_app', text: 'Catalog', web_app: { url: DEFAULT_CATALOG_URL } } });
  console.log('Кнопка меню: «Catalog» → каталог');
}

// 6. Проверка живой функции (первые секунды после выкладки может отвечать старая версия / 404 — ждём)
const startUpdate = { update_id: 1, message: { message_id: 1, chat: { id: 1, type: 'private' }, text: '/start' } };
const call = (secretHeader: string | null) =>
  fetch(functionUrl, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(secretHeader ? { 'x-telegram-bot-api-secret-token': secretHeader } : {}) },
    body: JSON.stringify(startUpdate),
  });
let ok = false;
for (let i = 0; i < 12 && !ok; i++) {
  const [stranger, real] = await Promise.all([call(null), call(webhookSecret)]);
  const body = real.ok ? ((await real.json().catch(() => null)) as { method?: string; text?: string } | null) : null;
  ok = stranger.status === 401 && body?.method === 'sendMessage' && /test version|тестовая версия/i.test(body.text ?? '');
  if (!ok) await new Promise((r) => setTimeout(r, 5000));
}
const info = await tg<{ url: string; last_error_message?: string }>('getWebhookInfo');
if (!ok || info.url !== functionUrl) {
  console.error(`Стоп: функция не ответила как надо (вебхук: ${info.url || 'нет'}${info.last_error_message ? `, ошибка: ${info.last_error_message}` : ''})`);
  process.exit(1);
}
console.log(`Готово: @${me.username} отвечает на /start (чужие запросы — 401). Откройте бота и нажмите «Start».`);
