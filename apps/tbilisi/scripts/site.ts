/**
 * Где живёт публичное демо Тбилиси — общее для выкладки сайта (deploy-demo.ts) и бота (deploy-bot.ts).
 * Сайт — GitHub Pages публичного репо (в нём только собранный сайт); заявки и бот — Edge Functions песочницы.
 */
import { homedir } from 'node:os';
import { join } from 'node:path';

export const DEMO_REPO = '8vechera/tbilisi-demo';

/** Адрес Mini App (его же вписывают в @BotFather как «главный Mini App»). */
export const DEMO_URL = 'https://8vechera.github.io/tbilisi-demo/';

/** Источник запросов сайта (CORS функции заявок). */
export const DEMO_ORIGIN = new URL(DEMO_URL).origin;

/** Бот каталога (username без @) — его создаёт владелец в @BotFather; вне Telegram заявка ведёт в него. */
export const BOT_USERNAME = 'FlatInTbilisiTestBot';

export const LEAD_FUNCTION = 'tbilisi-lead';
export const BOT_FUNCTION = 'tbilisi-bot';

/** Адрес функции в проекте Supabase. */
export function functionUrl(supabaseUrl: string, name: string): string {
  return `${supabaseUrl.replace(/\/+$/, '')}/functions/v1/${name}`;
}

/** Секреты из ~/.secrets/tbilisi.env (или TBILISI_SECRETS): строки `ИМЯ=значение`. */
export function secretsFile(): string {
  return process.env['TBILISI_SECRETS'] ?? join(homedir(), '.secrets', 'tbilisi.env');
}
