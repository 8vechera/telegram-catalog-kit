import { describe, expect, it } from 'vitest';
import { intlLocale, matchLanguage, pickLanguage } from './lang';

const LANGS = ['en', 'ru', 'ka'] as const;

describe('matchLanguage', () => {
  it('по основной части кода, без учёта регистра', () => {
    expect(matchLanguage('ru', LANGS)).toBe('ru');
    expect(matchLanguage('ru-RU', LANGS)).toBe('ru');
    expect(matchLanguage('KA', LANGS)).toBe('ka');
    expect(matchLanguage('en_GB', LANGS)).toBe('en');
    expect(matchLanguage('uk', LANGS)).toBeNull();
    expect(matchLanguage('', LANGS)).toBeNull();
    expect(matchLanguage(null, LANGS)).toBeNull();
  });
});

describe('pickLanguage', () => {
  it('выбор пользователя → Telegram → по умолчанию', () => {
    expect(pickLanguage({ supported: LANGS, fallback: 'en', stored: 'ka', telegram: 'ru' })).toBe('ka');
    expect(pickLanguage({ supported: LANGS, fallback: 'en', stored: null, telegram: 'ru' })).toBe('ru');
    expect(pickLanguage({ supported: LANGS, fallback: 'en', stored: 'de', telegram: 'uk' })).toBe('en');
    expect(pickLanguage({ supported: LANGS, fallback: 'en' })).toBe('en');
  });
});

describe('intlLocale', () => {
  it('en-US / ru-RU / ka-GE; незнакомый — как есть', () => {
    expect(intlLocale('en')).toBe('en-US');
    expect(intlLocale('ru')).toBe('ru-RU');
    expect(intlLocale('ka')).toBe('ka-GE');
    expect(intlLocale('de')).toBe('de');
  });
});
