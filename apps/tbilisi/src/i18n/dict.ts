/**
 * Помощники словарей. Модуль без импортов и без побочных эффектов: его читают приложение, vite.config (Node) и тесты.
 *
 * Ключи у всех трёх словарей ОДИНАКОВЫЕ (проверяют компилятор — тип `Dictionary` из en.ts — и тест i18n.test.ts):
 * поэтому множественное число всегда пишется через `plural()` — он выдаёт все четыре формы i18next
 * (`_one / _few / _many / _other`) в любом языке. Английскому и грузинскому нужны только one / other: недостающие
 * формы повторяют `other` (i18next их для этих языков просто не выбирает).
 */

export interface PluralForms {
  one: string;
  /** Русский: 2–4 («2 квартиры»). */
  few?: string;
  /** Русский: 5–20 («5 квартир»). */
  many?: string;
  other: string;
}

export type PluralKeys<K extends string> = `${K}_${'one' | 'few' | 'many' | 'other'}`;

/** `plural('found', { one: '{{count}} flat', other: '{{count}} flats' })` → `{ found_one, found_few, found_many, found_other }`. */
export function plural<K extends string>(key: K, forms: PluralForms): Record<PluralKeys<K>, string> {
  return {
    [`${key}_one`]: forms.one,
    [`${key}_few`]: forms.few ?? forms.other,
    [`${key}_many`]: forms.many ?? forms.other,
    [`${key}_other`]: forms.other,
  } as Record<PluralKeys<K>, string>;
}

/** Форма словаря: те же ключи, строки — любые. */
export type DictShape<T> = { [K in keyof T]: T[K] extends string ? string : DictShape<T[K]> };

/** Все ключи-листья словаря: `catalog.found_one`, … (для теста одинаковых ключей). */
export function leafKeys(obj: object, prefix = ''): string[] {
  return Object.entries(obj).flatMap(([k, v]) =>
    typeof v === 'object' && v !== null ? leafKeys(v as object, `${prefix}${k}.`) : [`${prefix}${k}`],
  );
}
