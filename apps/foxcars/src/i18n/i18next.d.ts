import 'i18next';
import type { ru } from './ru';

// Типизированные ключи: t('catalog.showMore') проверяется компилятором.
declare module 'i18next' {
  interface CustomTypeOptions {
    defaultNS: 'translation';
    resources: { translation: typeof ru };
  }
}
