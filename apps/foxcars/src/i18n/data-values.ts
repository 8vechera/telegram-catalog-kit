/**
 * Значения из постов канала → подписи на языке интерфейса. В базе значения хранятся как пишет FoxCars
 * (по-русски: повреждения, продавец); здесь — их перевод. Ключ — значение как в базе; нет перевода — подпись =
 * значение как есть (так и в русском интерфейсе: для него словаря значений нет).
 *
 * Повреждения — обратно в термины аукционов (Copart / IAAI): канал переводит их с английского.
 * Новое значение из канала (см. _import/parse_report.md) — дописать сюда и в DAMAGE_GROUPS (filters.config.ts);
 * тест i18n.test.ts проверяет, что у значений групп и фикстур перевод есть.
 * Штаты — не здесь: подпись берётся по коду штата (`states` в словарях).
 */
import type { AppLang } from './locale';

type ValueLabels = Readonly<Record<string, string>>;

export interface DataValues {
  damage: ValueLabels;
  seller: ValueLabels;
}

export const dataValues: Partial<Record<AppLang, DataValues>> = {
  en: {
    damage: {
      'передняя часть': 'Front end',
      'задняя часть': 'Rear end',
      'левая сторона': 'Left side',
      'правая сторона': 'Right side',
      'слева спереди': 'Left front',
      'справа спереди': 'Right front',
      'слева сзади': 'Left rear',
      'справа сзади': 'Right rear',
      'передняя и задняя части': 'Front & rear',
      'левая и правая стороны': 'Both sides',
      крыша: 'Roof',
      днище: 'Undercarriage',
      'по всему кузову': 'All over',
      опрокидывание: 'Rollover',
      подвеска: 'Suspension',
      двигатель: 'Engine',
      трансмиссия: 'Transmission',
      электрика: 'Electrical',
      'механическая неисправность': 'Mechanical failure', // не «Mechanical»: так называется группа
      затопление: 'Water / flood',
      'затопление пресной водой': 'Fresh water',
      град: 'Hail',
      'пожар в салоне': 'Burn — interior',
      'наружные повреждения от пожара': 'Burn — exterior',
      'повреждения от непогоды': 'Storm damage',
      'последствия угона': 'Theft',
      вандализм: 'Vandalism',
      'биологическое загрязнение': 'Biohazard',
      'характер не уточнён': 'Unspecified',
    },
    seller: {
      'страховая компания': 'Insurance company',
      'лизинговая компания': 'Leasing company',
      дилер: 'Dealer',
    },
  },
};
