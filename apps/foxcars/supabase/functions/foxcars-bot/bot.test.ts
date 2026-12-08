import { describe, expect, it } from 'vitest';
import { botTexts, buildReply, configFromEnv, DEFAULT_CATALOG_URL, handleWebhook, type BotConfig, type TgUpdate } from './bot';

const cfg: BotConfig = { webhookSecret: 's3cret-abc', catalogUrl: 'https://example.test/catalog/', lang: 'en' };

const update = (text: string | undefined, type = 'private'): TgUpdate => ({
  update_id: 1,
  message: { message_id: 10, chat: { id: 4242, type }, ...(text === undefined ? {} : { text }) },
});

const post = (body: unknown, secret: string | null = cfg.webhookSecret, raw?: string) =>
  new Request('https://fn.test/foxcars-bot', {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(secret === null ? {} : { 'x-telegram-bot-api-secret-token': secret }) },
    body: raw ?? JSON.stringify(body),
  });

describe('бот: ответ на сообщения', () => {
  it('/start — приветствие, «каталог по кнопке», пометка «тестовая версия, данные неактуальны», кнопка Mini App', () => {
    const r = buildReply(update('/start'), cfg);
    expect(r).not.toBeNull();
    expect(r?.chat_id).toBe(4242);
    expect(r?.text).toContain('Welcome to FoxCars');
    expect(r?.text).toContain('button below');
    expect(r?.text).toMatch(/test version/i);
    expect(r?.text).toMatch(/not up to date/);
    expect(r?.reply_markup.inline_keyboard[0][0]).toEqual({ text: '🚗 Open catalog', web_app: { url: cfg.catalogUrl } });
  });

  it('/start с параметром и /start@bot — тоже приветствие', () => {
    expect(buildReply(update('/start car_30225'), cfg)?.text).toBe(botTexts('en').welcome);
    expect(buildReply(update('/start@FoxCarsDemoBot'), cfg)?.text).toBe(botTexts('en').welcome);
  });

  it('прочие сообщения (текст, фото без текста) — короткая подсказка с той же кнопкой и пометкой', () => {
    for (const text of ['hello', '/help', undefined, '/startup']) {
      const r = buildReply(update(text), cfg);
      expect(r?.text, String(text)).toBe(botTexts('en').hint);
      expect(r?.text).toMatch(/Test version/);
      expect(r?.reply_markup.inline_keyboard[0][0].web_app.url).toBe(cfg.catalogUrl);
    }
  });

  it('группы, каналы и обновления без сообщения — без ответа', () => {
    expect(buildReply(update('/start', 'group'), cfg)).toBeNull();
    expect(buildReply(update('/start', 'supergroup'), cfg)).toBeNull();
    expect(buildReply({ update_id: 2 }, cfg)).toBeNull();
  });

  it('по-русски — те же смыслы (язык — как у интерфейса)', () => {
    const r = buildReply(update('/start'), { ...cfg, lang: 'ru' });
    expect(r?.text).toContain('Добро пожаловать в FoxCars');
    expect(r?.text).toContain('кнопкой ниже');
    expect(r?.text).toMatch(/тестовая версия/i);
    expect(r?.text).toContain('неактуальны');
    expect(r?.reply_markup.inline_keyboard[0][0].text).toBe('🚗 Открыть каталог');
  });

  it('HTML-разметка текстов — только <b> и <i>, теги закрыты (parse_mode HTML)', () => {
    for (const lang of ['en', 'ru'] as const) {
      for (const text of [botTexts(lang).welcome, botTexts(lang).hint]) {
        const tags = [...text.matchAll(/<\/?([a-z]+)>/g)].map((m) => m[1]);
        expect(new Set(tags)).toEqual(new Set(tags.length ? tags.filter((t) => t === 'b' || t === 'i') : []));
        expect(text.match(/<[a-z]>/g)?.length).toBe(text.match(/<\/[a-z]>/g)?.length);
      }
    }
  });
});

describe('бот: вебхук', () => {
  it('без секрета или с чужим — 401; не POST — 405', async () => {
    expect((await handleWebhook(post(update('/start'), null), cfg)).status).toBe(401);
    expect((await handleWebhook(post(update('/start'), 'wrong-secret'), cfg)).status).toBe(401);
    expect((await handleWebhook(post(update('/start'), ''), { ...cfg, webhookSecret: '' })).status).toBe(401);
    expect((await handleWebhook(new Request('https://fn.test/foxcars-bot'), cfg)).status).toBe(405);
  });

  it('/start — 200 и метод sendMessage прямо в ответе вебхуку', async () => {
    const res = await handleWebhook(post(update('/start')), cfg);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('application/json');
    const body = (await res.json()) as { method: string; chat_id: number; parse_mode: string };
    expect(body).toMatchObject({ method: 'sendMessage', chat_id: 4242, parse_mode: 'HTML' });
  });

  it('нечего отвечать или битый JSON — 200 «ok» (Telegram не будет повторять)', async () => {
    for (const req of [post({ update_id: 3 }), post(update('/start', 'channel')), post(null, cfg.webhookSecret, '{oops')]) {
      const res = await handleWebhook(req, cfg);
      expect(res.status).toBe(200);
      expect(await res.text()).toBe('ok');
    }
  });

  it('конфиг из окружения: по умолчанию — адрес демо и английский', () => {
    const env: Record<string, string> = { WEBHOOK_SECRET: 'x' };
    expect(configFromEnv((n) => env[n])).toEqual({ webhookSecret: 'x', catalogUrl: DEFAULT_CATALOG_URL, lang: 'en' });
    expect(configFromEnv((n) => ({ BOT_LANG: 'ru' })[n]).lang).toBe('ru');
    expect(configFromEnv(() => undefined).webhookSecret).toBe('');
  });
});
