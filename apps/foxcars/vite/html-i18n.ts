/**
 * Тексты index.html — на языке интерфейса (src/i18n/locale.ts): метки `{{lang}}` и `{{t:ключ}}` (ключ словаря,
 * например `{{t:app.docTitle}}`) заменяются и в dev, и при сборке. Нет строки в словаре — ошибка (сборка падает).
 * Сам плагин — в ядре (`@catalog-kit/core/vite`); здесь — язык и словари FoxCars.
 */
import { htmlI18nPlugin as coreHtmlI18nPlugin, localizeHtml as coreLocalizeHtml } from '@catalog-kit/core/vite';
import type { Plugin } from 'vite';
import { APP_LANG, type AppLang } from '../src/i18n/locale.ts';
import { translations } from '../src/i18n/resources.ts';

export function localizeHtml(html: string, lang: AppLang = APP_LANG): string {
  return coreLocalizeHtml(html, { lang, dict: translations[lang] });
}

export function htmlI18nPlugin(): Plugin {
  return coreHtmlI18nPlugin({ lang: APP_LANG, dict: translations[APP_LANG] });
}
