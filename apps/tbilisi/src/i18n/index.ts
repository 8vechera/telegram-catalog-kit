/**
 * Язык интерфейса на лету (ядро — createAppI18n): сохранённый выбор пользователя → язык Telegram (`language_code`) →
 * английский. Выбор в переключателе запоминается (localStorage), `<html lang>` следует за языком.
 */
import { createAppI18n } from '@catalog-kit/core/i18n';
import { DEFAULT_LANG, LANG_STORAGE_KEY, translations } from './resources';

export const appI18n = createAppI18n({ resources: translations, fallback: DEFAULT_LANG, storageKey: LANG_STORAGE_KEY });

export default appI18n.i18n;
