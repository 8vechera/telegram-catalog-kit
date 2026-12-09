/**
 * Словари EN / RU / KA: одинаковые ключи (компилятор проверяет форму, тест — ещё и что нет лишних), множественное
 * число по правилам языка, плейсхолдеры совпадают, в строках нет чужой письменности.
 */
import i18next from 'i18next';
import { describe, expect, it } from 'vitest';
import { initI18n } from '@catalog-kit/core/i18n';
import { leafKeys } from './dict';
import { translations, type AppLang } from './resources';

const LANGS = Object.keys(translations) as AppLang[];
const CYRILLIC = /\p{Script=Cyrillic}/u;
const GEORGIAN = /\p{Script=Georgian}/u;

function leaves(obj: object, prefix = ''): [string, string][] {
  return Object.entries(obj).flatMap(([k, v]): [string, string][] =>
    typeof v === 'object' && v !== null ? leaves(v as object, `${prefix}${k}.`) : [[`${prefix}${k}`, String(v)]],
  );
}

const placeholders = (s: string) => [...s.matchAll(/\{\{\s*(\w+)\s*\}\}/g)].map((m) => m[1]).sort();

describe('словари', () => {
  it('языки и порядок переключателя: EN, RU, KA', () => {
    expect(LANGS).toEqual(['en', 'ru', 'ka']);
  });

  it('ключи одинаковые у всех языков', () => {
    const en = leafKeys(translations.en).sort();
    expect(en.length).toBeGreaterThan(100);
    for (const lang of LANGS) expect(leafKeys(translations[lang]).sort(), lang).toEqual(en);
  });

  it('строки непустые, плейсхолдеры {{…}} как в английском', () => {
    const en = new Map(leaves(translations.en));
    for (const lang of LANGS) {
      for (const [key, value] of leaves(translations[lang])) {
        expect(value.trim(), `${lang}: ${key}`).not.toBe('');
        expect(placeholders(value), `${lang}: ${key}`).toEqual(placeholders(en.get(key) ?? ''));
      }
    }
  });

  it('ключи ядра (core.*) есть: их читают компоненты ядра', () => {
    for (const key of ['core.retry', 'core.close', 'core.from', 'core.to', 'core.fromValue', 'core.toValue']) {
      for (const lang of LANGS) expect(leafKeys(translations[lang]), `${lang}: ${key}`).toContain(key);
    }
  });

  it('в строках нет чужой письменности: EN — ни кириллицы, ни грузинского; RU — без грузинского; KA — без кириллицы', () => {
    for (const [key, v] of leaves(translations.en)) {
      expect(CYRILLIC.test(v) || GEORGIAN.test(v), `en: ${key} = ${v}`).toBe(false);
    }
    for (const [key, v] of leaves(translations.ru)) expect(GEORGIAN.test(v), `ru: ${key} = ${v}`).toBe(false);
    for (const [key, v] of leaves(translations.ka)) expect(CYRILLIC.test(v), `ka: ${key} = ${v}`).toBe(false);
  });
});

describe('множественное число (i18next)', () => {
  const i18n = initI18n({ resources: translations, fallback: 'en', language: 'en', htmlLang: false }, i18next.createInstance());

  it('английский: 1 flat / 2 flats', async () => {
    await i18n.changeLanguage('en');
    expect(i18n.t('catalog.found', { count: 1 })).toBe('1 flat');
    expect(i18n.t('catalog.found', { count: 2 })).toBe('2 flats');
  });

  it('русский: 1 / 2 / 5 / 21 — три формы', async () => {
    await i18n.changeLanguage('ru');
    const forms = [1, 2, 5, 21].map((n) => i18n.t('catalog.found', { count: n }));
    expect(new Set(forms.map((f) => f.replace(/\d+\s*/, ''))).size).toBe(3);
    expect(forms[0]?.replace(/\d+\s*/, '')).toBe(forms[3]?.replace(/\d+\s*/, ''));
    for (const f of forms) expect(CYRILLIC.test(f)).toBe(true);
  });

  it('грузинский: одна форма, строка из словаря ka (не запасной английский)', async () => {
    await i18n.changeLanguage('ka');
    expect(i18n.t('catalog.found', { count: 1 })).toBe('1 ბინა');
    expect(i18n.t('catalog.found', { count: 7 })).toBe('7 ბინა');
  });
});
