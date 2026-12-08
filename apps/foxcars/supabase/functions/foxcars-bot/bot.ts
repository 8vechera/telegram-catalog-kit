/**
 * Бот FoxCars (демо): на /start — приветствие, кнопка «Open catalog» (Mini App) и пометка «тестовая версия,
 * данные неактуальны» (по итогам ревью 02.12). На любое другое сообщение — короткая подсказка с той же кнопкой.
 *
 * Работает вебхуком в Supabase Edge Function (index.ts): Telegram присылает обновление, ответ уходит прямо в
 * ответе на вебхук (`{ method: 'sendMessage', … }`) — токен бота функции не нужен. Подлинность запроса —
 * заголовок `X-Telegram-Bot-Api-Secret-Token` (секрет задаёт scripts/deploy-bot.ts при setWebhook).
 *
 * Модуль без Deno и Node API — его же проверяют тесты (vitest).
 */

export type BotLang = 'en' | 'ru';

export interface BotConfig {
  /** Секрет вебхука (тот же, что в setWebhook → secret_token). Пустой — все запросы отклоняются. */
  webhookSecret: string;
  /** Адрес Mini App. */
  catalogUrl: string;
  /** Язык ответов — как у интерфейса каталога (src/i18n/locale.ts, с 02.12 — en). */
  lang: BotLang;
}

export const DEFAULT_CATALOG_URL = 'https://8vechera.github.io/foxcars-demo/';

/** Ровно то, что нужно боту из Update (https://core.telegram.org/bots/api#update). */
export interface TgUpdate {
  update_id: number;
  message?: {
    message_id: number;
    chat: { id: number; type: string };
    text?: string;
  };
}

export interface SendMessage {
  method: 'sendMessage';
  chat_id: number;
  text: string;
  parse_mode: 'HTML';
  link_preview_options: { is_disabled: true };
  reply_markup: { inline_keyboard: [[{ text: string; web_app: { url: string } }]] };
}

const TEXTS: Record<BotLang, { welcome: string; hint: string; button: string }> = {
  en: {
    welcome: [
      '👋 <b>Welcome to FoxCars!</b>',
      '',
      'Cars from US insurance auctions: photos, specs, Buy Now prices and auction dates.',
      '',
      '🚗 The catalog opens with the button below.',
      '',
      '⚠️ <i>This is a test version: the cars and prices in the catalog are not up to date and are shown for demonstration only.</i>',
    ].join('\n'),
    hint: '🚗 The catalog opens with the button below.\n\n⚠️ <i>Test version: the data is not up to date.</i>',
    button: '🚗 Open catalog',
  },
  ru: {
    welcome: [
      '👋 <b>Добро пожаловать в FoxCars!</b>',
      '',
      'Машины со страховых аукционов США: фото, характеристики, цены Buy Now и даты торгов.',
      '',
      '🚗 Каталог открывается кнопкой ниже.',
      '',
      '⚠️ <i>Это тестовая версия: машины и цены в каталоге неактуальны и показаны только для демонстрации.</i>',
    ].join('\n'),
    hint: '🚗 Каталог открывается кнопкой ниже.\n\n⚠️ <i>Тестовая версия: данные неактуальны.</i>',
    button: '🚗 Открыть каталог',
  },
};

export function botTexts(lang: BotLang) {
  return TEXTS[lang];
}

/** Ответ на обновление: только личные сообщения; /start (с параметром или без) — приветствие, прочее — подсказка. */
export function buildReply(update: TgUpdate, cfg: Pick<BotConfig, 'catalogUrl' | 'lang'>): SendMessage | null {
  const msg = update.message;
  if (!msg || msg.chat.type !== 'private') return null;
  const t = TEXTS[cfg.lang];
  const isStart = /^\/start(?:@\w+)?(?:\s|$)/.test(msg.text ?? '');
  return {
    method: 'sendMessage',
    chat_id: msg.chat.id,
    text: isStart ? t.welcome : t.hint,
    parse_mode: 'HTML',
    link_preview_options: { is_disabled: true },
    reply_markup: { inline_keyboard: [[{ text: t.button, web_app: { url: cfg.catalogUrl } }]] },
  };
}

/** Сравнение секрета без раннего выхода (время ответа не подсказывает совпавшие символы). */
function sameSecret(a: string, b: string): boolean {
  if (a.length !== b.length || a.length === 0) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/**
 * Обработчик вебхука. 401 — чужой запрос; 200 — всё остальное (иначе Telegram будет повторять одно и то же
 * обновление): с телом-методом `sendMessage`, если есть что ответить, иначе «ok».
 */
export async function handleWebhook(req: Request, cfg: BotConfig): Promise<Response> {
  if (req.method !== 'POST') return new Response('method not allowed', { status: 405 });
  if (!sameSecret(req.headers.get('x-telegram-bot-api-secret-token') ?? '', cfg.webhookSecret)) {
    return new Response('forbidden', { status: 401 });
  }
  let update: TgUpdate;
  try {
    update = (await req.json()) as TgUpdate;
  } catch {
    return new Response('ok'); // мусор — не повторять
  }
  const reply = buildReply(update, cfg);
  if (!reply) return new Response('ok');
  return new Response(JSON.stringify(reply), { headers: { 'content-type': 'application/json' } });
}

/** Конфиг из переменных окружения функции (секреты Supabase). */
export function configFromEnv(get: (name: string) => string | undefined): BotConfig {
  const lang = get('BOT_LANG');
  return {
    webhookSecret: get('WEBHOOK_SECRET') ?? '',
    catalogUrl: get('CATALOG_URL') ?? DEFAULT_CATALOG_URL,
    lang: lang === 'ru' ? 'ru' : 'en',
  };
}
