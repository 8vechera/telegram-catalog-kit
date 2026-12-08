import { describe, expect, it } from 'vitest';
import type { CoreT } from '@catalog-kit/core/react';
import { createFixtureCars } from '../data/fixtures';
import i18n from '.';
import { en } from './en';
import { valueLabels } from './labels';
import { APP_LANG } from './locale';
import { ru } from './ru';

/** Все ключи-листья словаря: «catalog.found_one», … */
function leafKeys(obj: object, prefix = ''): string[] {
  return Object.entries(obj).flatMap(([k, v]) =>
    typeof v === 'object' && v !== null ? leafKeys(v as object, `${prefix}${k}.`) : [`${prefix}${k}`],
  );
}

const t = i18n.t.bind(i18n) as unknown as CoreT;
const labels = valueLabels(t);

describe('словари', () => {
  it('en повторяет ru ключ в ключ (кроме русских форм мн. числа _few / _many)', () => {
    const ruKeys = leafKeys(ru).filter((k) => !/_(few|many)$/.test(k));
    expect(leafKeys(en).sort()).toEqual(ruKeys.sort());
  });

  it('язык интерфейса — из locale.ts; мн. число по правилам языка', () => {
    expect(i18n.language).toBe(APP_LANG);
    expect(APP_LANG).toBe('en'); // решено на ревью 02.12
    expect(t('catalog.found', { count: 1 })).toBe('1 car found');
    expect(t('catalog.found', { count: 40 })).toBe('40 cars found');
    expect(t('catalog.found', { count: 1058 })).toBe('1,058 cars found'); // разряды — по-английски
    expect(t('catalog.shownOf', { shown: 24, total: 1058 })).toBe('Showing 24 of 1,058');
    expect(t('car.auctionIn', { count: 2 })).toBe('in 2 days');
  });

  it('названия штатов в ru — как пишет канал (фикстуры повторяют его написание)', () => {
    for (const car of createFixtureCars(new Date('2026-12-01T12:00:00Z'))) {
      if (!car.state_code) continue;
      expect(ru.states[car.state_code as keyof typeof ru.states], car.state_code).toBe(car.state);
    }
  });
});

describe('подписи значений из базы', () => {
  it('повреждения и продавец — переводом, неизвестное — как есть', () => {
    expect(labels.damage('передняя часть')).toBe('Front end');
    expect(labels.damage('пожар в салоне')).toBe('Burn — interior');
    expect(labels.damage('что-то новое')).toBe('что-то новое');
    expect(labels.seller('страховая компания')).toBe('Insurance company');
  });

  it('штат — по коду; без кода — по названию из базы; незнакомое название — как есть', () => {
    expect(labels.state({ state: 'Техас', state_code: 'TX' })).toBe('Texas');
    expect(labels.state({ state: 'Пуэрто-Рико', state_code: null })).toBe('Puerto Rico');
    expect(labels.state({ state: 'Неизвестно', state_code: null })).toBe('Неизвестно');
    expect(labels.state({ state: null, state_code: null })).toBeNull();
  });

  it('пометка к документу: «отметка X» → «Title brand: X»', () => {
    expect(labels.titleNote('отметка BRANDED IF REBUILT')).toBe('Title brand: BRANDED IF REBUILT');
    expect(labels.titleNote('NON-PUBLIC')).toBe('NON-PUBLIC');
  });
});
