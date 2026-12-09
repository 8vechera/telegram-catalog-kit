/**
 * Куда уходят заявки (P3) — из окружения сборки (src/env.d.ts). Режим формы:
 * - `send` — в Telegram и адрес функции задан: заявка уходит риелтору;
 * - `telegram` — вне Telegram, но бот известен: форма предлагает открыть каталог в Telegram (заявка без подписи
 *   Telegram не принимается — так риелтор знает, кто пишет, а чат не засыпает спам);
 * - `demo` — dev / фикстуры: проверка формы и уведомление «демо».
 */
import { normalizeTelegramUsername } from '@catalog-kit/core';

const rawUrl = import.meta.env.VITE_LEAD_URL?.trim() ?? '';

export const LEAD_URL: string | null = /^(https:\/\/|http:\/\/localhost[:/])/.test(rawUrl) ? rawUrl : null;

export const BOT_USERNAME: string | null = normalizeTelegramUsername(import.meta.env.VITE_BOT_USERNAME);

export type LeadMode = 'send' | 'telegram' | 'demo';

export function leadMode(inTelegram: boolean, leadUrl: string | null, bot: string | null): LeadMode {
  if (!leadUrl) return 'demo';
  if (inTelegram) return 'send';
  return bot ? 'telegram' : 'demo';
}

/** Квартира в Mini App бота: `t.me/<бот>?startapp=753` (нужен «главный Mini App» в @BotFather). */
export function botListingUrl(bot: string, listingId: number): string {
  return `https://t.me/${bot}?startapp=${String(listingId)}`;
}
