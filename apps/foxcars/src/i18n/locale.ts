/**
 * Язык интерфейса — одна точка переключения. С 02.12 — английский (решено на ревью).
 *
 * Русский словарь (ru.ts) остаётся полным: вернуть русский = `APP_LANG = 'ru'` — подстроятся словарь, даты и
 * числа (format.ts), index.html (vite/html-i18n.ts) и подпись заставки (vite/splash.ts).
 * Модуль без побочных эффектов: его читают и приложение, и vite-плагины, и тесты.
 */
export type AppLang = 'ru' | 'en';

export const APP_LANG = 'en' as AppLang;

/**
 * Язык постов канала FoxCars: на нём текст поста (`raw_text`) и значения из базы — повреждения, штат, продавец.
 * Их подписи на других языках — в data-values.ts; текст поста показываем, только если язык совпадает.
 */
export const POST_LANG = 'ru' as AppLang;

const INTL: Record<AppLang, string> = { en: 'en-US', ru: 'ru-RU' };

/** Локаль для Intl (числа, даты): en-US — «$9,900», «Dec 3»; ru-RU — «$9 900», «3 дек». */
export const INTL_LOCALE = INTL[APP_LANG];
