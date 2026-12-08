import { initI18n } from '@catalog-kit/core/i18n';
import { APP_LANG } from './locale';
import { translations } from './resources';

/**
 * Язык интерфейса — locale.ts (с 02.12 — английский), фиксированный: без языка Telegram и без переключателя
 * (это ядро умеет — createAppI18n, для Тбилиси). Русский словарь на месте — переключение одной строкой в locale.ts.
 */
const i18n = initI18n({ resources: translations, fallback: APP_LANG, language: APP_LANG });

export default i18n;
