/**
 * Заявка на просмотр (макет A5) — чистая логика: проверка контакта, текст по умолчанию, тело запроса к функции
 * tbilisi-lead (P3: функция проверяет подпись Telegram и шлёт заявку в чат риелтора). Обе кнопки формы отправляют
 * одну и ту же заявку — кнопка лишь говорит, где риелтору ответить (Telegram / WhatsApp); номер риелтора не нужен.
 */
import { getWebApp, normalizeTelegramUsername } from '@catalog-kit/core';

export type Contact = { kind: 'phone'; value: string } | { kind: 'telegram'; value: string };

const PHONE_CHARS = /^\+?[\d\s()-]+$/;

/**
 * «Телефон или Telegram»: телефон — цифры (7–15) с «+», пробелами, скобками и дефисами → `+995555123456`;
 * иначе username Telegram (`@name`, `name`, `t.me/name`) → `@name`. Пусто или не подошло — null.
 */
export function parseContact(raw: string): Contact | null {
  const s = raw.trim();
  if (!s) return null;
  if (PHONE_CHARS.test(s)) {
    const digits = s.replace(/\D/g, '');
    if (digits.length < 7 || digits.length > 15) return null;
    return { kind: 'phone', value: `${s.startsWith('+') ? '+' : ''}${digits}` };
  }
  const username = normalizeTelegramUsername(s);
  return username ? { kind: 'telegram', value: `@${username}` } : null;
}

/** Контакт по умолчанию — @username пользователя Telegram (если есть), вне Telegram — пусто. */
export function defaultContact(): string {
  const username = getWebApp()?.initDataUnsafe.user?.username;
  return username ? `@${username}` : '';
}

/** Сегодня в часовом поясе устройства — YYYY-MM-DD (минимум для «Когда хотите заехать»). */
export function localToday(now: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${String(now.getFullYear())}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export interface RequestDraft {
  contact: string;
  comment: string;
  moveIn: string;
}

/** Где риелтору ответить — по нажатой кнопке. */
export type ReplyVia = 'telegram' | 'whatsapp';

export interface RequestErrors {
  /** `invalid` — ни телефон, ни @username; `whatsapp` — для WhatsApp нужен телефон. */
  contact?: 'invalid' | 'whatsapp';
  moveIn?: true;
}

/** Проверка формы: контакт обязателен (для WhatsApp — телефон); дата — необязательна, но не в прошлом. */
export function validateRequest(draft: RequestDraft, today: string = localToday(), via: ReplyVia = 'telegram'): RequestErrors {
  const errors: RequestErrors = {};
  const contact = parseContact(draft.contact);
  if (!contact) errors.contact = 'invalid';
  else if (via === 'whatsapp' && contact.kind !== 'phone') errors.contact = 'whatsapp';
  if (draft.moveIn && (!/^\d{4}-\d{2}-\d{2}$/.test(draft.moveIn) || draft.moveIn < today)) errors.moveIn = true;
  return errors;
}

/** Тело POST в функцию tbilisi-lead (контракт — supabase/functions/tbilisi-lead/lead.ts, parseLeadBody). */
export interface LeadPayload {
  initData: string;
  listingId: number;
  contact: string;
  replyVia: ReplyVia;
  comment: string;
  moveIn: string;
  lang: 'en' | 'ru' | 'ka';
}

export function buildLeadPayload(
  listingId: number,
  draft: RequestDraft,
  via: ReplyVia,
  lang: LeadPayload['lang'],
  initData: string,
): LeadPayload {
  const contact = parseContact(draft.contact);
  return {
    initData,
    listingId,
    contact: contact?.value ?? draft.contact.trim(),
    replyVia: via,
    comment: draft.comment.trim(),
    moveIn: draft.moveIn,
    lang,
  };
}

/** Чем кончилась отправка: `rate` — лимит заявок, `auth` — подпись Telegram устарела, `listing` — квартиры нет. */
export type SendResult = 'ok' | 'rate' | 'auth' | 'listing' | 'error';

/** POST в функцию; сеть, таймаут (15 с) и неожиданные ответы — `error`. */
export async function sendLead(url: string, payload: LeadPayload, fetchFn: typeof fetch = fetch): Promise<SendResult> {
  try {
    const res = await fetchFn(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(15_000),
    });
    if (res.ok) return 'ok';
    if (res.status === 429) return 'rate';
    if (res.status === 401) return 'auth';
    if (res.status === 404) return 'listing';
    return 'error';
  } catch {
    return 'error';
  }
}
