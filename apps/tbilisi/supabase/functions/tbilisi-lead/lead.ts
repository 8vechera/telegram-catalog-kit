/**
 * «Заявка на просмотр» из Mini App → чат риелтора в Telegram (P3). Логика Edge Function tbilisi-lead (вход — index.ts).
 *
 * Порядок: CORS → initData (подпись токеном бота, не старше суток) → поля → квартира опубликована (цена и адрес —
 * из базы, не из запроса) → лимиты и строка в tbilisi_leads — ОДНИМ вызовом базы под замком (функция
 * tbilisi_submit_lead: параллельные запросы не проскочат лимит; сами лимиты — там же) → sendMessage в чат риелтора →
 * отметка доставки. Сайт к таблице доступа не имеет: функция ходит в PostgREST секретным ключом проекта.
 * Чужим (без подписи Telegram) — 401; ошибки отдаются кодом, без подробностей.
 *
 * Секреты функций Supabase — общие на проект (песочница: рядом бот FoxCars) → у нас имена с префиксом TBILISI_.
 */
import { verifyInitData, type TgInitUser } from '../_shared/init-data.ts';

export interface LeadConfig {
  botToken: string;
  /** Чат риелтора: личка с ботом (id > 0) или группа (id < 0). */
  chatId: string;
  supabaseUrl: string;
  secretKey: string;
  /** Откуда можно слать из браузера (адрес демо, dev); пусто — любой источник. */
  allowedOrigins: readonly string[];
  /** Кнопка «Открыть квартиру»: t.me/<бот>?startapp=<id> (нужен «главный Mini App» бота) … */
  botUsername: string | null;
  /** … иначе — ссылка на каталог (`<адрес>#/listing/<id>`). */
  catalogUrl: string | null;
}

export interface LeadDeps {
  fetch: typeof fetch;
  /** Секунды Unix. */
  now: () => number;
}

/** SUPABASE_SECRET_KEYS (Supabase кладёт сам) — JSON { имя: ключ }; нужен ключ «default». */
function defaultSecretKey(raw: string | undefined): string {
  try {
    const keys: unknown = JSON.parse(raw ?? '{}');
    const key = typeof keys === 'object' && keys !== null ? (keys as Record<string, unknown>)['default'] : undefined;
    return typeof key === 'string' ? key : '';
  } catch {
    return '';
  }
}

/** Секреты функции → конфиг; чего-то обязательного нет — null (функция ответит 503). */
export function configFromEnv(get: (name: string) => string | undefined): LeadConfig | null {
  const botToken = get('TBILISI_BOT_TOKEN') ?? '';
  const chatId = get('TBILISI_LEADS_CHAT_ID') ?? '';
  const supabaseUrl = (get('SUPABASE_URL') ?? '').replace(/\/+$/, '');
  const secretKey = defaultSecretKey(get('SUPABASE_SECRET_KEYS'));
  if (!/^\d+:[\w-]{30,}$/.test(botToken) || !/^-?\d{1,20}$/.test(chatId) || !supabaseUrl || !secretKey) return null;
  const origins = (get('TBILISI_ALLOWED_ORIGINS') ?? '')
    .split(',')
    .map((o) => o.trim().replace(/\/+$/, ''))
    .filter(Boolean);
  const bot = (get('TBILISI_BOT_USERNAME') ?? '').replace(/^@/, '');
  const catalog = (get('TBILISI_CATALOG_URL') ?? '').trim();
  return {
    botToken,
    chatId,
    supabaseUrl,
    secretKey,
    allowedOrigins: origins,
    botUsername: /^[A-Za-z][A-Za-z0-9_]{3,31}$/.test(bot) ? bot : null,
    catalogUrl: /^https:\/\//.test(catalog) ? catalog : null,
  };
}

/* Лимиты (3 заявки за 10 минут и 10 в сутки на человека, 200 в сутки на всех) — в базе, в функции
   tbilisi_submit_lead (миграция 20261209210000_leads_submit.sql): проверка и запись под одним замком. */

const MAX_BODY_BYTES = 16 * 1024;
const COMMENT_MAX = 1000;

/* ── проверка полей ─────────────────────────────────────────────────────────────────────────────────── */

export type ReplyVia = 'telegram' | 'whatsapp';
export type Lang = 'ru' | 'en' | 'ka';

export interface LeadInput {
  listingId: number;
  /** `+995555123456` или `@username`. */
  contact: string;
  replyVia: ReplyVia;
  comment: string | null;
  moveIn: string | null;
  lang: Lang;
}

/** Как parseContact во фронте (features/listing/request.ts): телефон 7–15 цифр или username Telegram. */
export function normalizeContact(raw: string): string | null {
  const s = raw.trim();
  if (!s || s.length > 64) return null;
  if (/^\+?[\d\s()-]+$/.test(s)) {
    const digits = s.replace(/\D/g, '');
    if (digits.length < 7 || digits.length > 15) return null;
    return `${s.startsWith('+') ? '+' : ''}${digits}`;
  }
  const name = s
    .replace(/^https?:\/\/t\.me\//i, '')
    .replace(/^@/, '')
    .replace(/\/+$/, '');
  return /^[A-Za-z][A-Za-z0-9_]{3,31}$/.test(name) ? `@${name}` : null;
}

/** YYYY-MM-DD, настоящая дата, от «вчера» (часовые пояса) до +2 лет; иначе null. */
function parseMoveIn(raw: unknown, nowS: number): string | null | undefined {
  if (raw === undefined || raw === null || raw === '') return null;
  if (typeof raw !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(raw)) return undefined;
  const t = Date.parse(`${raw}T00:00:00Z`) / 1000;
  if (!Number.isFinite(t) || new Date(t * 1000).toISOString().slice(0, 10) !== raw) return undefined;
  if (t < nowS - 2 * 86400 || t > nowS + 2 * 366 * 86400) return undefined;
  return raw;
}

/**
 * Невидимые символы, которыми можно замаскировать текст в чате риелтора: нулевой ширины и управление направлением
 * (RLO и т. п. переворачивают строку на экране). Вырезаются из комментария и имени клиента.
 */
const INVISIBLE = /[\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g;

export function stripInvisible(s: string): string {
  return s.replace(INVISIBLE, '');
}

/** Убрать управляющие и невидимые символы (кроме перевода строки), лишние пустые строки и пробелы по краям. */
function cleanComment(raw: string): string {
  return stripInvisible(raw)
    .replace(/\r\n?/g, '\n')
    // eslint-disable-next-line no-control-regex -- именно управляющие символы и вырезаем
    .replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Имя из профиля Telegram: без невидимых символов, не длиннее `max` символов (по кодовым точкам — эмодзи не рвём). */
export function displayName(user: TgInitUser, max = 128): string {
  const name = stripInvisible([user.first_name, user.last_name].filter(Boolean).join(' ')).trim();
  return Array.from(name).slice(0, max).join('');
}

export type InputCheck = { ok: true; input: LeadInput; initData: string } | { ok: false; field: string };

export function parseLeadBody(body: unknown, nowS: number): InputCheck {
  if (typeof body !== 'object' || body === null) return { ok: false, field: 'body' };
  const b = body as Record<string, unknown>;
  const initData = typeof b['initData'] === 'string' ? b['initData'] : '';
  if (!initData) return { ok: false, field: 'initData' };
  const listingId = b['listingId'];
  if (typeof listingId !== 'number' || !Number.isSafeInteger(listingId) || listingId <= 0 || listingId > 999_999_999) {
    return { ok: false, field: 'listingId' };
  }
  const replyVia = b['replyVia'];
  if (replyVia !== 'telegram' && replyVia !== 'whatsapp') return { ok: false, field: 'replyVia' };
  const contact = typeof b['contact'] === 'string' ? normalizeContact(b['contact']) : null;
  if (!contact || (replyVia === 'whatsapp' && contact.startsWith('@'))) return { ok: false, field: 'contact' };
  const rawComment = b['comment'];
  if (rawComment !== undefined && rawComment !== null && typeof rawComment !== 'string') return { ok: false, field: 'comment' };
  const comment = typeof rawComment === 'string' ? cleanComment(rawComment) : '';
  if (comment.length > COMMENT_MAX) return { ok: false, field: 'comment' };
  const moveIn = parseMoveIn(b['moveIn'], nowS);
  if (moveIn === undefined) return { ok: false, field: 'moveIn' };
  const lang = b['lang'] === 'ru' || b['lang'] === 'ka' ? b['lang'] : 'en';
  return { ok: true, initData, input: { listingId, contact, replyVia, comment: comment || null, moveIn, lang } };
}

/* ── сообщение риелтору ─────────────────────────────────────────────────────────────────────────────── */

export interface ListingInfo {
  id: number;
  price_usd: number | null;
  bedrooms: number | null;
  area_m2: number | null;
  address: { ru?: string } | null;
  districts: { name: { ru?: string } | null } | null;
}

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** 1200 → «1 200» (пробел между тысячами; без Intl — одинаково в Deno и Node). */
function thousands(n: number): string {
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}

function bedroomsRu(n: number): string {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (n === 0) return 'студия';
  if (mod10 === 1 && mod100 !== 11) return `${String(n)} спальня`;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return `${String(n)} спальни`;
  return `${String(n)} спален`;
}

const LANG_NAMES: Record<Lang, string> = { ru: 'русский', en: 'английский', ka: 'грузинский' };

/** Текст (HTML Telegram) и кнопки. Язык — русский: риелтор ведёт канал по-русски. */
export function buildMessage(
  lead: LeadInput,
  user: TgInitUser,
  listing: ListingInfo,
  config: Pick<LeadConfig, 'botUsername' | 'catalogUrl'>,
): { text: string; buttons: { text: string; url: string }[] } {
  const specs = [
    listing.price_usd !== null ? `$${thousands(listing.price_usd)} / мес` : null,
    listing.bedrooms !== null ? bedroomsRu(listing.bedrooms) : null,
    listing.area_m2 !== null ? `${String(listing.area_m2).replace('.', ',')} м²` : null,
  ].filter(Boolean);
  const place = [listing.districts?.name?.ru, listing.address?.ru].filter(Boolean).join(', ');
  const name = displayName(user) || 'Без имени';
  const who = `<a href="tg://user?id=${String(user.id)}">${esc(name)}</a>${user.username ? ` (@${esc(user.username)})` : ''}`;
  const replyLabel = lead.replyVia === 'whatsapp' ? 'Ответить в WhatsApp' : 'Ответить в Telegram';
  // контакт клиент вписывает сам: чужой @username — повод насторожиться (подпись Telegram — только у аккаунта выше)
  const foreign =
    lead.contact.startsWith('@') && lead.contact.slice(1).toLowerCase() !== (user.username ?? '').toLowerCase()
      ? ' ⚠️ не аккаунт отправителя'
      : '';
  const lines = [
    `<b>Заявка на просмотр · #${String(listing.id)}</b>`,
    specs.length > 0 ? esc(specs.join(' · ')) : null,
    place ? esc(place) : null,
    '',
    `<b>Клиент:</b> ${who}`,
    `<b>${replyLabel}:</b> ${esc(lead.contact)}${foreign}`,
    lead.moveIn ? `<b>Заехать:</b> ${lead.moveIn.split('-').reverse().join('.')}` : null,
    lead.comment ? `<b>Комментарий:</b>\n${esc(lead.comment)}` : null,
    `<i>Язык интерфейса: ${LANG_NAMES[lead.lang]}</i>`,
  ];
  const buttons: { text: string; url: string }[] = [];
  if (lead.replyVia === 'whatsapp') {
    buttons.push({ text: 'Написать в WhatsApp', url: `https://wa.me/${lead.contact.replace(/\D/g, '')}` });
  } else if (lead.contact.startsWith('@')) {
    buttons.push({ text: 'Написать в Telegram', url: `https://t.me/${lead.contact.slice(1)}` });
  }
  if (config.botUsername) {
    buttons.push({ text: 'Открыть квартиру', url: `https://t.me/${config.botUsername}?startapp=${String(listing.id)}` });
  } else if (config.catalogUrl) {
    buttons.push({ text: 'Открыть квартиру', url: `${config.catalogUrl.replace(/#.*$/, '')}#/listing/${String(listing.id)}` });
  }
  return { text: lines.filter((l): l is string => l !== null).join('\n'), buttons };
}

/* ── HTTP ───────────────────────────────────────────────────────────────────────────────────────────── */

type ErrorCode = 'method' | 'origin' | 'too_large' | 'invalid' | 'auth' | 'listing' | 'rate' | 'delivery' | 'config' | 'server';

function corsHeaders(origin: string | null, config: LeadConfig | null): Record<string, string> {
  if (!origin) return {};
  const allowed = !config || config.allowedOrigins.length === 0 || config.allowedOrigins.includes(origin);
  return allowed
    ? {
        'access-control-allow-origin': origin,
        'access-control-allow-methods': 'POST, OPTIONS',
        'access-control-allow-headers': 'content-type',
        'access-control-max-age': '86400',
        vary: 'Origin',
      }
    : { vary: 'Origin' };
}

function json(status: number, body: object, cors: Record<string, string>): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...cors } });
}

function fail(status: number, error: ErrorCode, cors: Record<string, string>, field?: string): Response {
  return json(status, field ? { error, field } : { error }, cors);
}

/** PostgREST секретным ключом (обходит RLS — только для этой функции). */
function rest(config: LeadConfig, deps: LeadDeps, path: string, init: RequestInit = {}): Promise<Response> {
  return deps.fetch(`${config.supabaseUrl}/rest/v1/${path}`, {
    ...init,
    headers: { apikey: config.secretKey, 'content-type': 'application/json', ...(init.headers as Record<string, string>) },
  });
}

/**
 * Тело запроса — не больше MAX_BODY_BYTES, считая по ходу чтения: без Content-Length (chunked) req.text() сначала
 * прочитал бы всё целиком, а это ещё до проверки подписи.
 */
async function readBody(req: Request): Promise<unknown> {
  const declared = Number(req.headers.get('content-length') ?? '0');
  if (declared > MAX_BODY_BYTES) throw new RangeError('too large');
  const chunks: Uint8Array[] = [];
  let size = 0;
  if (req.body) {
    const reader = (req.body as ReadableStream<Uint8Array>).getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_BODY_BYTES) {
        await reader.cancel().catch(() => undefined);
        throw new RangeError('too large');
      }
      chunks.push(value);
    }
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const c of chunks) {
    bytes.set(c, offset);
    offset += c.byteLength;
  }
  return JSON.parse(new TextDecoder().decode(bytes)) as unknown;
}

export async function handleLead(req: Request, config: LeadConfig | null, deps: LeadDeps): Promise<Response> {
  const origin = req.headers.get('origin');
  const cors = corsHeaders(origin, config);
  if (origin && !('access-control-allow-origin' in cors)) return fail(403, 'origin', cors);
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (req.method !== 'POST') return fail(405, 'method', cors);
  if (!config) return fail(503, 'config', cors);

  let body: unknown;
  try {
    body = await readBody(req);
  } catch (e) {
    return e instanceof RangeError ? fail(413, 'too_large', cors) : fail(400, 'invalid', cors, 'body');
  }
  const nowS = deps.now();
  const parsed = parseLeadBody(body, nowS);
  if (!parsed.ok) return parsed.field === 'initData' ? fail(401, 'auth', cors) : fail(400, 'invalid', cors, parsed.field);
  const auth = await verifyInitData(parsed.initData, config.botToken, nowS);
  if (!auth.ok) return fail(401, 'auth', cors);
  const { input } = parsed;

  try {
    const found = await rest(
      config,
      deps,
      `listings?select=id,price_usd,bedrooms,area_m2,address,districts(name)&id=eq.${String(input.listingId)}&status=eq.published`,
    );
    if (!found.ok) throw new Error(`listing: ${String(found.status)}`);
    const listing = ((await found.json()) as ListingInfo[])[0];
    if (!listing) return fail(404, 'listing', cors);

    // лимиты и запись — одним вызовом под замком в базе; null — лимит, строка не записана
    const submitted = await rest(config, deps, 'rpc/tbilisi_submit_lead', {
      method: 'POST',
      body: JSON.stringify({
        lead: {
          listing_id: listing.id,
          tg_user_id: auth.user.id,
          tg_username: auth.user.username?.slice(0, 32) ?? null,
          tg_name: displayName(auth.user) || null,
          contact: input.contact,
          reply_via: input.replyVia,
          comment: input.comment,
          move_in: input.moveIn,
          lang: input.lang,
        },
      }),
    });
    if (!submitted.ok) throw new Error(`submit: ${String(submitted.status)}`);
    const leadId: unknown = await submitted.json();
    if (leadId === null) return fail(429, 'rate', cors);
    if (typeof leadId !== 'number' || !Number.isSafeInteger(leadId)) throw new Error('submit: unexpected answer');

    const { text, buttons } = buildMessage(input, auth.user, listing, config);
    const sent = await deps.fetch(`https://api.telegram.org/bot${config.botToken}/sendMessage`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        chat_id: config.chatId,
        text,
        parse_mode: 'HTML',
        link_preview_options: { is_disabled: true },
        ...(buttons.length > 0 ? { reply_markup: { inline_keyboard: buttons.map((b) => [b]) } } : {}),
      }),
    });
    const result = (await sent.json().catch(() => ({}))) as { ok?: boolean; description?: string };
    await rest(config, deps, `tbilisi_leads?id=eq.${String(leadId)}`, {
      method: 'PATCH',
      body: JSON.stringify(
        result.ok
          ? { sent_at: new Date(nowS * 1000).toISOString() }
          : { send_error: (result.description ?? `HTTP ${String(sent.status)}`).slice(0, 500) },
      ),
    }).catch(() => undefined);
    if (!result.ok) return fail(502, 'delivery', cors);
    return json(200, { ok: true }, cors);
  } catch {
    return fail(500, 'server', cors);
  }
}
