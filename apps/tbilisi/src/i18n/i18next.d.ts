import 'i18next';
import type { en } from './en';

// Типизированные ключи: t('catalog.showMore') проверяется компилятором (источник формы — en.ts).
declare module 'i18next' {
  interface CustomTypeOptions {
    defaultNS: 'translation';
    resources: { translation: typeof en };
  }
}
