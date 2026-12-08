import i18next from 'i18next';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createAppI18n, initI18n } from './app-i18n';

const resources = {
  en: { hello: 'Hello', only: { en: 'Only in English' } },
  ru: { hello: 'Привет' },
  ka: { hello: 'გამარჯობა' },
};

/** localStorage в памяти (в node его нет). */
function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => {
      data.set(k, v);
    },
    data,
  };
}

/** Окно Telegram: initDataUnsafe от SDK или только параметры запуска в hash / sessionStorage. */
function stubTelegramWindow(opts: { sdkLang?: string; hash?: string; session?: string }) {
  vi.stubGlobal('window', {
    Telegram: opts.sdkLang
      ? { WebApp: { initData: 'x', initDataUnsafe: { user: { id: 1, language_code: opts.sdkLang } } } }
      : undefined,
    location: { hash: opts.hash ?? '', search: '' },
    sessionStorage: { getItem: () => opts.session ?? null },
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('initI18n', () => {
  it('заданный язык, fallback для недостающих строк, <html lang>', () => {
    const doc = { documentElement: { lang: '' } };
    vi.stubGlobal('document', doc);
    const i18n = initI18n({ resources, fallback: 'en', language: 'ru' }, i18next.createInstance());
    expect(i18n.language).toBe('ru');
    expect(i18n.t('hello')).toBe('Привет');
    expect(i18n.t('only.en')).toBe('Only in English');
    expect(doc.documentElement.lang).toBe('ru');
  });

  it('двоеточие в ключе — не пространство имён (значения из базы)', () => {
    const i18n = initI18n(
      { resources: { en: { values: { 'a:b': 'A colon B' } } }, fallback: 'en', language: 'en', htmlLang: false },
      i18next.createInstance(),
    );
    expect(i18n.t('values.a:b')).toBe('A colon B');
  });
});

describe('createAppI18n', () => {
  it('без выбора и вне Telegram — язык по умолчанию', () => {
    const app = createAppI18n({ resources, fallback: 'en', storageKey: 'lang' }, i18next.createInstance());
    expect(app.language()).toBe('en');
    expect(app.languages).toEqual(['en', 'ru', 'ka']);
    expect(app.intlLocale()).toBe('en-US');
  });

  it('язык Telegram из SDK (ru-RU → ru)', () => {
    stubTelegramWindow({ sdkLang: 'ru-RU' });
    const app = createAppI18n({ resources, fallback: 'en' }, i18next.createInstance());
    expect(app.language()).toBe('ru');
  });

  it('язык Telegram до загрузки SDK — из hash запуска', () => {
    const initData = new URLSearchParams({ user: JSON.stringify({ id: 1, language_code: 'ka' }), hash: 'h' });
    const hash = `#${new URLSearchParams({ tgWebAppData: initData.toString(), tgWebAppVersion: '8.0' }).toString()}`;
    stubTelegramWindow({ hash });
    const app = createAppI18n({ resources, fallback: 'en' }, i18next.createInstance());
    expect(app.language()).toBe('ka');
    expect(app.i18n.t('hello')).toBe('გამარჯობა');
  });

  it('язык Telegram при повторном заходе — из sessionStorage SDK', () => {
    const initData = new URLSearchParams({ user: JSON.stringify({ language_code: 'ru' }) }).toString();
    stubTelegramWindow({ session: JSON.stringify({ tgWebAppData: initData }) });
    expect(createAppI18n({ resources, fallback: 'en' }, i18next.createInstance()).language()).toBe('ru');
  });

  it('выбор пользователя главнее Telegram, запоминается, <html lang> следует', async () => {
    stubTelegramWindow({ sdkLang: 'ru' });
    const storage = memoryStorage({ lang: 'ka' });
    vi.stubGlobal('localStorage', storage);
    const doc = { documentElement: { lang: '' } };
    vi.stubGlobal('document', doc);
    const app = createAppI18n({ resources, fallback: 'en', storageKey: 'lang' }, i18next.createInstance());
    expect(app.language()).toBe('ka');
    expect(doc.documentElement.lang).toBe('ka');

    await app.setLanguage('en');
    expect(app.language()).toBe('en');
    expect(app.i18n.t('hello')).toBe('Hello');
    expect(storage.data.get('lang')).toBe('en');
    expect(doc.documentElement.lang).toBe('en');
  });

  it('telegram: false — язык Telegram не читается', () => {
    stubTelegramWindow({ sdkLang: 'ru' });
    expect(createAppI18n({ resources, fallback: 'en', telegram: false }, i18next.createInstance()).language()).toBe(
      'en',
    );
  });
});
