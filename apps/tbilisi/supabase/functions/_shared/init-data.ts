/**
 * Проверка initData Telegram Mini App на сервере (core.telegram.org/bots/webapps → «Validating data received via the
 * Mini App»): строка проверки — все поля, кроме `hash`, по алфавиту, `ключ=значение` через перевод строки;
 * ключ — HMAC-SHA-256(токен бота, ключ «WebAppData»); `hash` — hex HMAC-SHA-256(строка проверки, ключ).
 *
 * Поле `signature` (Bot API 8.0, подпись Ed25519 для третьих лиц) по тексту доков входит в «все поля»; на случай,
 * если клиент считает иначе, второй проход — без него. Обе проверки — тем же секретным токеном, защиту это не
 * ослабляет. Только Web Crypto: код одинаково работает в Deno (Supabase Edge Functions) и в Node (vitest).
 */

export interface TgInitUser {
  id: number;
  first_name?: string;
  last_name?: string;
  username?: string;
  language_code?: string;
}

export type InitDataCheck =
  | { ok: true; user: TgInitUser; authDate: number }
  | { ok: false; reason: 'malformed' | 'hash' | 'expired' | 'user' };

/** initData живёт, пока открыт Mini App: сутки — с запасом на «открыл утром, отправил вечером». */
export const INIT_DATA_MAX_AGE_S = 24 * 60 * 60;
/** Часы устройства и сервера расходятся — дата из будущего допустима на 5 минут. */
const CLOCK_SKEW_S = 5 * 60;
const MAX_LENGTH = 8192;

const encoder = new TextEncoder();

async function hmac(key: Uint8Array | string, message: string): Promise<Uint8Array> {
  const raw = typeof key === 'string' ? encoder.encode(key) : key;
  const cryptoKey = await crypto.subtle.importKey('raw', raw, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', cryptoKey, encoder.encode(message)));
}

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Сравнение за одинаковое время (не выдаёт, сколько первых знаков совпало). */
function sameHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function checkString(fields: ReadonlyMap<string, string>, skip: ReadonlySet<string>): string {
  return [...fields]
    .filter(([key]) => !skip.has(key))
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([key, value]) => `${key}=${value}`)
    .join('\n');
}

/** hash для набора полей — нужен и тестам, и выкладке (самопроверка функции подписанной тестовой заявкой). */
export async function signInitData(fields: Readonly<Record<string, string>>, botToken: string): Promise<string> {
  const secret = await hmac('WebAppData', botToken);
  const hash = toHex(await hmac(secret, checkString(new Map(Object.entries(fields)), new Set())));
  return new URLSearchParams({ ...fields, hash }).toString();
}

function parseUser(raw: string | undefined): TgInitUser | null {
  if (!raw) return null;
  try {
    const user: unknown = JSON.parse(raw);
    if (typeof user !== 'object' || user === null) return null;
    const u = user as Record<string, unknown>;
    if (typeof u['id'] !== 'number' || !Number.isSafeInteger(u['id']) || u['id'] <= 0) return null;
    const str = (key: string) => (typeof u[key] === 'string' && u[key] !== '' ? u[key] : undefined);
    return {
      id: u['id'],
      first_name: str('first_name'),
      last_name: str('last_name'),
      username: str('username'),
      language_code: str('language_code'),
    };
  } catch {
    return null;
  }
}

/** Проверить initData токеном бота. `nowS` — текущее время в секундах (тесты подставляют своё). */
export async function verifyInitData(
  initData: string,
  botToken: string,
  nowS: number,
  maxAgeS: number = INIT_DATA_MAX_AGE_S,
): Promise<InitDataCheck> {
  if (!initData || initData.length > MAX_LENGTH || !botToken) return { ok: false, reason: 'malformed' };
  const fields = new Map<string, string>();
  for (const [key, value] of new URLSearchParams(initData)) {
    if (fields.has(key)) return { ok: false, reason: 'malformed' }; // повтор ключа — не от Telegram
    fields.set(key, value);
  }
  const hash = fields.get('hash');
  if (!hash || !/^[0-9a-f]{64}$/.test(hash)) return { ok: false, reason: 'malformed' };

  const secret = await hmac('WebAppData', botToken);
  const variants = fields.has('signature') ? [new Set(['hash']), new Set(['hash', 'signature'])] : [new Set(['hash'])];
  let valid = false;
  for (const skip of variants) {
    if (sameHex(toHex(await hmac(secret, checkString(fields, skip))), hash)) {
      valid = true;
      break;
    }
  }
  if (!valid) return { ok: false, reason: 'hash' };

  const authDate = Number(fields.get('auth_date'));
  if (!Number.isSafeInteger(authDate) || authDate <= 0) return { ok: false, reason: 'malformed' };
  if (nowS - authDate > maxAgeS || authDate - nowS > CLOCK_SKEW_S) return { ok: false, reason: 'expired' };

  const user = parseUser(fields.get('user'));
  if (!user) return { ok: false, reason: 'user' };
  return { ok: true, user, authDate };
}
