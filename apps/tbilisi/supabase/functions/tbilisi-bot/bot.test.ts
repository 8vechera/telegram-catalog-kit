import { describe, expect, it } from 'vitest';
import { botLang, buildReply, configFromEnv, handleWebhook, type TgUpdate } from './bot.ts';

const CATALOG = 'https://demo.example.github.io/tbilisi/';
const cfg = { webhookSecret: 's3cret-value', catalogUrl: CATALOG };

const update = (text: string, lang?: string, type = 'private'): TgUpdate => ({
  update_id: 1,
  message: { message_id: 1, chat: { id: 10, type }, from: { id: 10, language_code: lang }, text },
});

const call = (body: unknown, secret: string | null, method = 'POST') =>
  handleWebhook(
    new Request('https://x/', {
      method,
      headers: secret ? { 'x-telegram-bot-api-secret-token': secret } : {},
      body: method === 'POST' ? JSON.stringify(body) : undefined,
    }),
    cfg,
  );

describe('tbilisi-bot', () => {
  it('язык ответа — по языку Telegram: ru, ka, остальное — en', () => {
    expect(botLang('ru')).toBe('ru');
    expect(botLang('ka')).toBe('ka');
    expect(botLang('en-US')).toBe('en');
    expect(botLang('de')).toBe('en');
    expect(botLang(undefined)).toBe('en');
  });

  it('/start — приветствие с кнопкой каталога (Mini App) и пометкой «демо»', () => {
    const ru = buildReply(update('/start', 'ru'), cfg);
    expect(ru?.text).toContain('Квартиры в Тбилиси');
    expect(ru?.text).toContain('Демо-версия');
    expect(ru?.reply_markup).toEqual({ inline_keyboard: [[{ text: '🏠 Открыть каталог', web_app: { url: CATALOG } }]] });
    expect(buildReply(update('/start 753', 'ka'), cfg)?.text).toContain('ბინები თბილისში');
    expect(buildReply(update('/start', 'en'), cfg)?.text).toContain('Flats in Tbilisi');
  });

  it('прочее — подсказка; группы — молчание; без адреса каталога — без кнопки', () => {
    expect(buildReply(update('hello', 'en'), cfg)?.text).toMatch(/^🏠 The catalog opens/);
    expect(buildReply(update('/start', 'ru', 'group'), cfg)).toBeNull();
    expect(buildReply(update('/start', 'ru'), { catalogUrl: '' })?.reply_markup).toBeUndefined();
  });

  it('тексты без контактов риелтора и названия канала', () => {
    for (const lang of ['ru', 'en', 'ka']) {
      const text = buildReply(update('/start', lang), cfg)?.text ?? '';
      expect(text).not.toMatch(/@\w|t\.me|\+\d{6,}/i);
    }
  });

  it('вебхук: без секрета или с чужим — 401; GET — 405; мусор — 200 «ok»; /start — sendMessage', async () => {
    expect((await call(update('/start'), null)).status).toBe(401);
    expect((await call(update('/start'), 'wrong-secret')).status).toBe(401);
    expect((await call(null, cfg.webhookSecret, 'GET')).status).toBe(405);
    const junk = await handleWebhook(
      new Request('https://x/', { method: 'POST', headers: { 'x-telegram-bot-api-secret-token': cfg.webhookSecret }, body: '{' }),
      cfg,
    );
    expect(await junk.text()).toBe('ok');
    const ok = await call(update('/start', 'ru'), cfg.webhookSecret);
    expect(((await ok.json()) as { method: string }).method).toBe('sendMessage');
  });

  it('секреты с префиксом TBILISI_ (у FoxCars в том же проекте — WEBHOOK_SECRET)', () => {
    const env: Record<string, string> = { WEBHOOK_SECRET: 'foxcars', TBILISI_WEBHOOK_SECRET: 'tb', TBILISI_CATALOG_URL: CATALOG };
    expect(configFromEnv((n) => env[n])).toEqual({ webhookSecret: 'tb', catalogUrl: CATALOG });
    expect(configFromEnv(() => undefined)).toEqual({ webhookSecret: '', catalogUrl: '' });
  });
});
