/**
 * Подписи значений из базы на языке интерфейса. Сами данные не трогаем: в базе — как пишет канал (по-русски),
 * подпись берётся из словаря (`values.*`, `states.*`), а нет её — показываем значение как есть.
 */
import { useCoreT, type CoreT } from '@catalog-kit/core/react';
import { useMemo } from 'react';
import type { Car } from '../data/schema';
import { ru } from './ru';

export interface ValueLabels {
  /** «передняя часть» → «Front end». */
  damage: (value: string) => string;
  /** «страховая компания» → «Insurance company». */
  seller: (value: string) => string;
  /** Штат по коду: TX → «Texas»; кода нет — код по названию из базы («Пуэрто-Рико» → PR), не нашёлся — как есть. */
  state: (car: Pick<Car, 'state' | 'state_code'>) => string | null;
  /** Пометка к документу: «отметка REBUILT» → «Title brand: REBUILT». */
  titleNote: (note: string) => string;
}

/** Код штата по названию, как его пишет канал (посты — по-русски; названия в ru.ts сверены с данными). */
const CODE_BY_POST_NAME = new Map(Object.entries(ru.states).map(([code, name]) => [name as string, code]));

/** Слово перед пометкой в базе (parse.py пишет «отметка REBUILT»). */
const TITLE_NOTE_PREFIX = /^отметка\s+/i;

export function valueLabels(t: CoreT): ValueLabels {
  return {
    damage: (v) => t(`values.damage.${v}`, { defaultValue: v }),
    seller: (v) => t(`values.seller.${v}`, { defaultValue: v }),
    state: (car) => {
      const code = car.state_code ?? (car.state === null ? undefined : CODE_BY_POST_NAME.get(car.state));
      return code ? t(`states.${code}`, { defaultValue: car.state ?? code }) : car.state;
    },
    titleNote: (note) =>
      TITLE_NOTE_PREFIX.test(note) ? t('car.titleBrand', { brand: note.replace(TITLE_NOTE_PREFIX, '') }) : note,
  };
}

export function useValueLabels(): ValueLabels {
  const t = useCoreT();
  return useMemo(() => valueLabels(t), [t]);
}
