/**
 * Бот каталога квартир (демо): на /start — приветствие, кнопка каталога (Mini App) и пометка «демо»; на любое другое
 * личное сообщение — короткая подсказка с той же кнопкой. Язык — по языку Telegram человека (ru / ka, иначе en).
 * Заявки бот не принимает: их шлёт сам каталог через функцию tbilisi-lead, бот только доставляет их риелтору.
 *
 * Вебхук в Supabase Edge Function (index.ts): ответ уходит прямо в ответе на вебхук (`{ method: 'sendMessage', … }`).
 * Подлинность запроса — заголовок `X-Telegram-Bot-Api-Secret-Token` (секрет задаёт scripts/deploy-bot.ts).
 * Секреты функций Supabase общие на проект (рядом бот FoxCars со своим WEBHOOK_SECRET) → имена с префиксом TBILISI_.
 *
 * Модуль без Deno и Node API — его же проверяют тесты (vitest).
 */

export type BotLang = 'en' | 'ru' | 'ka';

export interface BotConfig {
  /** Секрет вебхука (тот же, что в setWebhook → secret_token). Пустой — все запросы отклоняются. */
  webhookSecret: string;
  /** Адрес Mini App (демо на GitHub Pages). Пустой — кнопки нет, только текст. */
  catalogUrl: string;
}

/** Ровно то, что нужно боту из Update (https://core.telegram.org/bots/api#update). */
export interface TgUpdate {
  update_id: number;
  message?: {
    message_id: number;
    chat: { id: number; type: string };
    from?: { id: number; language_code?: string };
    text?: string;
  };
}

export interface SendMessage {
  method: 'sendMessage';
  chat_id: number;
  text: string;
  parse_mode: 'HTML';
  link_preview_options: { is_disabled: true };
  reply_markup?: { inline_keyboard: [[{ text: string; web_app: { url: string } }]] };
}

const TEXTS: Record<BotLang, { welcome: string; hint: string; button: string }> = {
  ru: {
    welcome: [
      '👋 <b>Квартиры в Тбилиси</b>',
      '',
      'Долгосрочная аренда: фото, цены в долларах и лари, квартиры на карте города.',
      '',
      '🏠 Каталог открывается кнопкой ниже. Понравилась квартира — оставьте заявку прямо в каталоге: риелтор ответит в Telegram или WhatsApp.',
      '',
      '⚠️ <i>Демо-версия: квартиры показаны для примера и могут быть уже сданы.</i>',
    ].join('\n'),
    hint: '🏠 Каталог открывается кнопкой ниже.\n\n⚠️ <i>Демо-версия: квартиры могут быть уже сданы.</i>',
    button: '🏠 Открыть каталог',
  },
  en: {
    welcome: [
      '👋 <b>Flats in Tbilisi</b>',
      '',
      'Long-term rent: photos, prices in dollars and lari, every flat on the city map.',
      '',
      '🏠 The catalog opens with the button below. Like a flat? Send a request right from the catalog: the realtor will reply in Telegram or WhatsApp.',
      '',
      '⚠️ <i>Demo version: the flats are examples and may already be rented.</i>',
    ].join('\n'),
    hint: '🏠 The catalog opens with the button below.\n\n⚠️ <i>Demo version: the flats may already be rented.</i>',
    button: '🏠 Open catalog',
  },
  ka: {
    welcome: [
      '👋 <b>ბინები თბილისში</b>',
      '',
      'გრძელვადიანი ქირა: ფოტოები, ფასები დოლარსა და ლარში, ბინები ქალაქის რუკაზე.',
      '',
      '🏠 კატალოგი იხსნება ქვემოთ მოცემული ღილაკით. მოგეწონათ ბინა? გაგზავნეთ განაცხადი პირდაპირ კატალოგიდან — რიელტორი გიპასუხებთ Telegram-ში ან WhatsApp-ში.',
      '',
      '⚠️ <i>დემო ვერსია: ბინები ნაჩვენებია მაგალითისთვის და შესაძლოა უკვე გაქირავებული იყოს.</i>',
    ].join('\n'),
    hint: '🏠 კატალოგი იხსნება ქვემოთ მოცემული ღილაკით.\n\n⚠️ <i>დემო ვერსია: ბინები შესაძლოა უკვე გაქირავებული იყოს.</i>',
    button: '🏠 კატალოგის გახსნა',
  },
};

export function botTexts(lang: BotLang) {
  return TEXTS[lang];
}

/** Язык Telegram («ru», «ka», «en-US»…) → язык ответа. */
export function botLang(code: string | undefined): BotLang {
  const base = (code ?? '').toLowerCase().split('-')[0];
  return base === 'ru' || base === 'ka' ? base : 'en';
}

/** Ответ на обновление: только личные сообщения; /start (с параметром или без) — приветствие, прочее — подсказка. */
export function buildReply(update: TgUpdate, cfg: Pick<BotConfig, 'catalogUrl'>): SendMessage | null {
  const msg = update.message;
  if (!msg || msg.chat.type !== 'private') return null;
  const t = TEXTS[botLang(msg.from?.language_code)];
  const isStart = /^\/start(?:@\w+)?(?:\s|$)/.test(msg.text ?? '');
  return {
    method: 'sendMessage',
    chat_id: msg.chat.id,
    text: isStart ? t.welcome : t.hint,
    parse_mode: 'HTML',
    link_preview_options: { is_disabled: true },
    ...(cfg.catalogUrl ? { reply_markup: { inline_keyboard: [[{ text: t.button, web_app: { url: cfg.catalogUrl } }]] } } : {}),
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

/** Конфиг из секретов функции (префикс TBILISI_ — см. шапку). */
export function configFromEnv(get: (name: string) => string | undefined): BotConfig {
  const url = (get('TBILISI_CATALOG_URL') ?? '').trim();
  return {
    webhookSecret: get('TBILISI_WEBHOOK_SECRET') ?? '',
    catalogUrl: /^https:\/\//.test(url) ? url : '',
  };
}
