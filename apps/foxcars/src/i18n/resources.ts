/**
 * Словари всех языков в виде ресурсов i18next: строки интерфейса + `values` — подписи значений из базы.
 * Без побочных эффектов (читают i18n/index.ts, vite/html-i18n.ts и тесты).
 */
import { dataValues } from './data-values.ts';
import { en } from './en.ts';
import type { AppLang } from './locale.ts';
import { ru } from './ru.ts';

export const translations: Record<AppLang, object> = {
  ru: { ...ru, ...(dataValues.ru && { values: dataValues.ru }) },
  en: { ...en, ...(dataValues.en && { values: dataValues.en }) },
};
