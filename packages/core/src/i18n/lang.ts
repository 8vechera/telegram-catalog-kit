/**
 * Выбор языка интерфейса — чистые функции (без DOM и i18next): что выбрал пользователь, что сказал Telegram,
 * что по умолчанию. Плюс локаль Intl для языка.
 */

/** Локаль Intl по языку интерфейса: числа, деньги, даты (`localeFormat` из `@catalog-kit/core`). */
export const INTL_LOCALES: Readonly<Record<string, string>> = { en: 'en-US', ru: 'ru-RU', ka: 'ka-GE' };

/** `en` → `en-US`, `ka` → `ka-GE`; незнакомый язык — как есть (Intl поймёт `de`). */
export function intlLocale(lang: string): string {
  return INTL_LOCALES[lang] ?? lang;
}

/**
 * Код языка (`ru`, `ru-RU`, `pt_BR`, `KA`) → поддерживаемый язык по основной части; не поддерживается — null.
 */
export function matchLanguage<L extends string>(code: string | null | undefined, supported: readonly L[]): L | null {
  if (!code) return null;
  const base = code.trim().toLowerCase().split(/[-_]/)[0];
  return supported.find((l) => l === base) ?? null;
}

export interface PickLanguageInput<L extends string> {
  supported: readonly L[];
  /** Ничего не подошло — этот. */
  fallback: L;
  /** Выбор пользователя (localStorage) — главнее всего. */
  stored?: string | null;
  /** `language_code` пользователя Telegram. */
  telegram?: string | null;
}

/** Язык при запуске: сохранённый выбор → язык Telegram → по умолчанию. */
export function pickLanguage<L extends string>(input: PickLanguageInput<L>): L {
  return (
    matchLanguage(input.stored, input.supported) ?? matchLanguage(input.telegram, input.supported) ?? input.fallback
  );
}
