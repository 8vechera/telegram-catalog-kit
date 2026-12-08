/**
 * Тексты index.html на языке интерфейса: метки `{{lang}}` и `{{t:ключ}}` (ключ словаря, например
 * `{{t:app.docTitle}}`) заменяются и в dev, и при сборке. Нет строки в словаре или непонятная метка — ошибка
 * (сборка падает). Приложение с выбором языка на лету собирает index.html на языке по умолчанию, дальше
 * `<html lang>` ведёт createAppI18n.
 */
import type { Plugin } from 'vite';

export interface HtmlI18nOptions {
  /** Язык: подставляется в `{{lang}}` и в текст ошибки. */
  lang: string;
  /** Словарь этого языка (объект строк, как в i18next). */
  dict: object;
}

const LABEL = /\{\{(?:lang|t:([\w.]+))\}\}/g;

const escapeHtml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function lookup(dict: object, key: string): string | undefined {
  let cur: unknown = dict;
  for (const k of key.split('.')) {
    if (typeof cur !== 'object' || cur === null) return undefined;
    cur = (cur as Record<string, unknown>)[k];
  }
  return typeof cur === 'string' ? cur : undefined;
}

export function localizeHtml(html: string, { lang, dict }: HtmlI18nOptions): string {
  const out = html.replace(LABEL, (_match, key: string | undefined) => {
    if (key === undefined) return lang;
    const value = lookup(dict, key);
    if (value === undefined) throw new Error(`index.html: нет строки «${key}» в словаре ${lang}`);
    return escapeHtml(value);
  });
  const left = /\{\{[^}]*\}\}/.exec(out);
  if (left) throw new Error(`index.html: непонятная метка ${left[0]} (ожидались {{lang}} и {{t:ключ}})`);
  return out;
}

export function htmlI18nPlugin(options: HtmlI18nOptions): Plugin {
  return {
    name: 'catalog-kit:html-i18n',
    transformIndexHtml: { order: 'pre', handler: (html) => localizeHtml(html, options) },
  };
}
