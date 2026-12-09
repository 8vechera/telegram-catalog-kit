import { describe, expect, it } from 'vitest';
import { signInitData } from '../_shared/init-data.ts';
import { buildMessage, configFromEnv, displayName, handleLead, normalizeContact, type LeadConfig, type ListingInfo } from './lead.ts';

const TOKEN = '123456789:fake-token-for-unit-tests-only';
const NOW = 1_765_000_000; // 2025-12-06
const ORIGIN = 'https://demo.example.github.io';

const config: LeadConfig = {
  botToken: TOKEN,
  chatId: '777',
  supabaseUrl: 'https://ref.supabase.co',
  secretKey: 'sb_secret_test',
  allowedOrigins: [ORIGIN],
  botUsername: 'flat_demo_bot',
  catalogUrl: null,
};

const LISTING: ListingInfo = {
  id: 753,
  price_usd: 1200,
  bedrooms: 2,
  area_m2: 74.5,
  address: { ru: 'ул. О. Лорткипанидзе 8' },
  districts: { name: { ru: 'Сабуртало' } },
};

const initData = (authDate = NOW - 60) =>
  signInitData(
    { auth_date: String(authDate), user: JSON.stringify({ id: 42, first_name: 'Нино', username: 'nino_tb' }) },
    TOKEN,
  );

interface Call {
  url: string;
  method: string;
  body: unknown;
  headers: Record<string, string>;
}

/**
 * Поддельные PostgREST и Telegram: записывают запросы, отвечают по сценарию. `submit` — ответ базы на
 * tbilisi_submit_lead: id новой заявки или null (лимит; сами лимиты проверяет тест доступа на настоящей базе).
 */
function fakeBackend(opts: { listing?: ListingInfo | null; submit?: number | null; telegramOk?: boolean } = {}) {
  const calls: Call[] = [];
  const respond = (input: string | URL | Request, init?: RequestInit): Response => {
    const url = input instanceof Request ? input.url : String(input);
    const method = init?.method ?? 'GET';
    const body: unknown = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined;
    calls.push({ url, method, body, headers: (init?.headers ?? {}) as Record<string, string> });
    if (url.includes('/rest/v1/listings')) {
      return Response.json(opts.listing === null ? [] : [opts.listing ?? LISTING]);
    }
    if (url.includes('/rest/v1/rpc/tbilisi_submit_lead') && method === 'POST') {
      return Response.json(opts.submit === undefined ? 5 : opts.submit);
    }
    if (url.includes('/rest/v1/tbilisi_leads') && method === 'PATCH') return new Response(null, { status: 204 });
    if (url.startsWith('https://api.telegram.org/')) {
      return opts.telegramOk === false
        ? Response.json({ ok: false, description: 'Bad Request: chat not found' }, { status: 400 })
        : Response.json({ ok: true, result: { message_id: 1 } });
    }
    return new Response('unexpected', { status: 500 });
  };
  const fetchFn = ((input: string | URL | Request, init?: RequestInit) =>
    Promise.resolve(respond(input, init))) as typeof fetch;
  return { calls, deps: { fetch: fetchFn, now: () => NOW } };
}

async function post(body: unknown, deps: ReturnType<typeof fakeBackend>['deps'], cfg: LeadConfig | null = config) {
  const req = new Request('https://ref.supabase.co/functions/v1/tbilisi-lead', {
    method: 'POST',
    headers: { origin: ORIGIN, 'content-type': 'application/json' },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
  return handleLead(req, cfg, deps);
}

const validBody = async (extra: Record<string, unknown> = {}) => ({
  initData: await initData(),
  listingId: 753,
  contact: '+995 555 12-34-56',
  replyVia: 'whatsapp',
  comment: 'Здравствуйте! <b>Когда</b> можно посмотреть?',
  moveIn: '2026-01-15',
  lang: 'ka',
  ...extra,
});

describe('handleLead — HTTP', () => {
  it('CORS: preflight со своего адреса — 204 с разрешением; с чужого — 403', async () => {
    const { deps } = fakeBackend();
    const own = await handleLead(new Request('https://x/', { method: 'OPTIONS', headers: { origin: ORIGIN } }), config, deps);
    expect(own.status).toBe(204);
    expect(own.headers.get('access-control-allow-origin')).toBe(ORIGIN);
    const other = await handleLead(new Request('https://x/', { method: 'OPTIONS', headers: { origin: 'https://evil.example' } }), config, deps);
    expect(other.status).toBe(403);
    expect(other.headers.get('access-control-allow-origin')).toBeNull();
  });

  it('без секретов — 503, GET — 405, мусор — 400, огромное тело — 413', async () => {
    const { deps } = fakeBackend();
    expect((await post(await validBody(), deps, null)).status).toBe(503);
    expect((await handleLead(new Request('https://x/', { method: 'GET' }), config, deps)).status).toBe(405);
    expect((await post('{not json', deps)).status).toBe(400);
    expect((await post({ ...(await validBody()), comment: 'x'.repeat(20_000) }, deps)).status).toBe(413);
  });

  it('огромное тело без Content-Length (по частям) — 413, дочитывать до конца не стали', async () => {
    const { calls, deps } = fakeBackend();
    let pulled = 0;
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        pulled += 1;
        if (pulled > 1000) controller.close();
        else controller.enqueue(new Uint8Array(4096).fill(32));
      },
    });
    const init = { method: 'POST', headers: { origin: ORIGIN }, body: stream, duplex: 'half' } as RequestInit;
    const req = new Request('https://ref.supabase.co/functions/v1/tbilisi-lead', init);
    expect(req.headers.get('content-length')).toBeNull();
    expect((await handleLead(req, config, deps)).status).toBe(413);
    expect(pulled).toBeLessThan(10);
    expect(calls).toHaveLength(0);
  });

  it('без initData или с поддельной подписью — 401, в базу и в Telegram ничего не уходит', async () => {
    const { calls, deps } = fakeBackend();
    expect((await post({ ...(await validBody()), initData: '' }, deps)).status).toBe(401);
    const forged = (await initData()).replace('nino_tb', 'admin');
    expect((await post({ ...(await validBody()), initData: forged }, deps)).status).toBe(401);
    const stale = await initData(NOW - 2 * 86400);
    expect((await post({ ...(await validBody()), initData: stale }, deps)).status).toBe(401);
    expect(calls).toHaveLength(0);
  });

  it('поля: WhatsApp без телефона, дата в прошлом, чужой replyVia — 400 с именем поля', async () => {
    const { deps } = fakeBackend();
    const field = async (extra: Record<string, unknown>) => (await (await post(await validBody(extra), deps)).json()) as { field?: string };
    expect(await field({ contact: '@nino_tb' })).toEqual({ error: 'invalid', field: 'contact' });
    expect(await field({ moveIn: '2020-01-01' })).toEqual({ error: 'invalid', field: 'moveIn' });
    expect(await field({ moveIn: '2026-02-30' })).toEqual({ error: 'invalid', field: 'moveIn' });
    expect(await field({ replyVia: 'sms' })).toEqual({ error: 'invalid', field: 'replyVia' });
    expect(await field({ listingId: '753' })).toEqual({ error: 'invalid', field: 'listingId' });
  });

  it('квартиры нет среди опубликованных — 404', async () => {
    const { deps } = fakeBackend({ listing: null });
    expect((await post(await validBody(), deps)).status).toBe(404);
  });

  it('база ответила «лимит» (null) — 429, в Telegram ничего не уходит', async () => {
    const { calls, deps } = fakeBackend({ submit: null });
    expect((await post(await validBody(), deps)).status).toBe(429);
    expect(calls.some((c) => c.url.startsWith('https://api.telegram.org/'))).toBe(false);
    expect(calls.some((c) => c.method === 'PATCH')).toBe(false);
  });

  it('странный ответ базы — 500, в Telegram ничего не уходит', async () => {
    const { calls, deps } = fakeBackend({ submit: '5; drop' as unknown as number });
    expect((await post(await validBody(), deps)).status).toBe(500);
    expect(calls.some((c) => c.url.startsWith('https://api.telegram.org/'))).toBe(false);
  });

  it('успех: строка в базе (контакт нормализован), сообщение в чат риелтора, отметка доставки', async () => {
    const { calls, deps } = fakeBackend();
    const res = await post(await validBody(), deps);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(res.headers.get('access-control-allow-origin')).toBe(ORIGIN);

    const lookup = calls.find((c) => c.url.includes('/rest/v1/listings'));
    expect(lookup?.url).toContain('id=eq.753&status=eq.published');
    expect(lookup?.headers['apikey']).toBe('sb_secret_test');

    const submit = calls.find((c) => c.url.endsWith('/rest/v1/rpc/tbilisi_submit_lead'));
    expect(submit?.method).toBe('POST');
    expect(submit?.headers['apikey']).toBe('sb_secret_test');
    expect(submit?.body).toEqual({
      lead: {
        listing_id: 753,
        tg_user_id: 42,
        tg_username: 'nino_tb',
        tg_name: 'Нино',
        contact: '+995555123456',
        reply_via: 'whatsapp',
        comment: 'Здравствуйте! <b>Когда</b> можно посмотреть?',
        move_in: '2026-01-15',
        lang: 'ka',
      },
    });

    const tg = calls.find((c) => c.url.startsWith('https://api.telegram.org/'));
    expect(tg?.url).toBe(`https://api.telegram.org/bot${TOKEN}/sendMessage`);
    const msg = tg?.body as { chat_id: string; text: string; parse_mode: string; reply_markup: unknown };
    expect(msg.chat_id).toBe('777');
    expect(msg.parse_mode).toBe('HTML');
    expect(msg.text).toContain('&lt;b&gt;Когда&lt;/b&gt;'); // текст клиента экранирован
    expect(msg.text).not.toContain('<b>Когда');
    expect(msg.reply_markup).toEqual({
      inline_keyboard: [
        [{ text: 'Написать в WhatsApp', url: 'https://wa.me/995555123456' }],
        [{ text: 'Открыть квартиру', url: 'https://t.me/flat_demo_bot?startapp=753' }],
      ],
    });

    const patch = calls.find((c) => c.method === 'PATCH');
    expect(patch?.url).toContain('tbilisi_leads?id=eq.5');
    expect(patch?.body).toEqual({ sent_at: new Date(NOW * 1000).toISOString() });
  });

  it('комментарий — без невидимых символов', async () => {
    const { calls, deps } = fakeBackend();
    expect((await post(await validBody({ comment: 'При\u202eвет\u2066!' }), deps)).status).toBe(200);
    const submit = calls.find((c) => c.url.endsWith('/rest/v1/rpc/tbilisi_submit_lead'));
    expect((submit?.body as { lead: { comment: string } }).lead.comment).toBe('Привет!');
  });

  it('Telegram не принял сообщение — 502, причина записана в заявку', async () => {
    const { calls, deps } = fakeBackend({ telegramOk: false });
    expect((await post(await validBody(), deps)).status).toBe(502);
    expect(calls.find((c) => c.method === 'PATCH')?.body).toEqual({ send_error: 'Bad Request: chat not found' });
  });
});

describe('buildMessage', () => {
  const user = { id: 42, first_name: 'Нино', username: 'nino_tb' };
  const lead = {
    listingId: 753,
    contact: '@nino_tb',
    replyVia: 'telegram' as const,
    comment: null,
    moveIn: null,
    lang: 'en' as const,
  };

  it('сводка квартиры из базы, ссылка на клиента, кнопка «Написать в Telegram»', () => {
    const { text, buttons } = buildMessage(lead, user, LISTING, config);
    expect(text).toBe(
      [
        '<b>Заявка на просмотр · #753</b>',
        '$1 200 / мес · 2 спальни · 74,5 м²',
        'Сабуртало, ул. О. Лорткипанидзе 8',
        '',
        '<b>Клиент:</b> <a href="tg://user?id=42">Нино</a> (@nino_tb)',
        '<b>Ответить в Telegram:</b> @nino_tb',
        '<i>Язык интерфейса: английский</i>',
      ].join('\n'),
    );
    expect(buttons[0]).toEqual({ text: 'Написать в Telegram', url: 'https://t.me/nino_tb' });
  });

  it('спальни по-русски, дата заезда, ссылка на каталог без бота', () => {
    const one = buildMessage({ ...lead, moveIn: '2027-01-15' }, user, { ...LISTING, bedrooms: 1 }, { botUsername: null, catalogUrl: 'https://x.github.io/demo/' });
    expect(one.text).toContain('1 спальня');
    expect(one.text).toContain('<b>Заехать:</b> 15.01.2027');
    expect(one.buttons.at(-1)).toEqual({ text: 'Открыть квартиру', url: 'https://x.github.io/demo/#/listing/753' });
    expect(buildMessage(lead, user, { ...LISTING, bedrooms: 5 }, config).text).toContain('5 спален');
    expect(buildMessage(lead, user, { ...LISTING, bedrooms: 0 }, config).text).toContain('студия');
  });

  it('имя клиента экранировано', () => {
    const { text } = buildMessage(lead, { id: 1, first_name: '<script>' }, LISTING, config);
    expect(text).toContain('&lt;script&gt;');
  });

  it('чужой @username в контакте — пометка; свой (без учёта регистра) и телефон — без неё', () => {
    expect(buildMessage({ ...lead, contact: '@someone_else' }, user, LISTING, config).text).toContain(
      '<b>Ответить в Telegram:</b> @someone_else ⚠️ не аккаунт отправителя',
    );
    expect(buildMessage({ ...lead, contact: '@Nino_TB' }, user, LISTING, config).text).not.toContain('⚠️');
    expect(buildMessage({ ...lead, contact: '+995555123456' }, user, LISTING, config).text).not.toContain('⚠️');
    // без username у отправителя любой @контакт — чужой
    expect(buildMessage(lead, { id: 42, first_name: 'Нино' }, LISTING, config).text).toContain('⚠️');
  });

  it('невидимые символы (RLO, нулевой ширины) вырезаны из комментария и имени', () => {
    const { text } = buildMessage({ ...lead, comment: null }, { id: 1, first_name: 'Ни\u202eно\u200b' }, LISTING, config);
    expect(text).toContain('>Нино</a>');
  });
});

describe('displayName', () => {
  it('имя + фамилия; обрезка по символам, а не по половинкам эмодзи', () => {
    expect(displayName({ id: 1, first_name: 'Нино', last_name: 'Б.' })).toBe('Нино Б.');
    const long = displayName({ id: 1, first_name: 'ab', last_name: '😀'.repeat(200) });
    expect(Array.from(long)).toHaveLength(128);
    expect(long.endsWith('😀')).toBe(true);
    expect(displayName({ id: 1, first_name: '\u200b' })).toBe('');
  });
});

describe('normalizeContact и configFromEnv', () => {
  it('телефон → цифры с «+», username → @name, прочее — null', () => {
    expect(normalizeContact(' +995 (555) 12-34-56 ')).toBe('+995555123456');
    expect(normalizeContact('https://t.me/nino_tb/')).toBe('@nino_tb');
    expect(normalizeContact('123')).toBeNull();
    expect(normalizeContact('call me')).toBeNull();
  });

  it('секреты с префиксом TBILISI_; без обязательных — null', () => {
    const env: Record<string, string> = {
      TBILISI_BOT_TOKEN: TOKEN,
      TBILISI_LEADS_CHAT_ID: '-1001234567890',
      SUPABASE_URL: 'https://ref.supabase.co/',
      SUPABASE_SECRET_KEYS: JSON.stringify({ default: 'sb_secret_x' }),
      TBILISI_ALLOWED_ORIGINS: 'https://a.github.io/, http://localhost:5175',
      TBILISI_BOT_USERNAME: '@flat_demo_bot',
    };
    expect(configFromEnv((n) => env[n])).toEqual({
      botToken: TOKEN,
      chatId: '-1001234567890',
      supabaseUrl: 'https://ref.supabase.co',
      secretKey: 'sb_secret_x',
      allowedOrigins: ['https://a.github.io', 'http://localhost:5175'],
      botUsername: 'flat_demo_bot',
      catalogUrl: null,
    });
    expect(configFromEnv((n) => (n === 'TBILISI_BOT_TOKEN' ? undefined : env[n]))).toBeNull();
    expect(configFromEnv((n) => (n === 'BOT_TOKEN' ? TOKEN : n === 'TBILISI_BOT_TOKEN' ? undefined : env[n]))).toBeNull();
  });
});
