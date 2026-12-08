/**
 * Тест-контракт «конфиг фильтров ↔ данные».
 * 1) каждый field / fields / sort.field конфига существует в Zod-схеме Car;
 * 2) по каждому фильтру фильтрация и честные фасеты работают на фикстурах и согласованы друг с другом;
 * 3) у каждого фильтра/сортировки есть подпись в словаре каждого языка; у вариантов с подписями из словаря —
 *    тоже (enum — все варианты; свободные строки — значения фикстур и групп).
 * В P2 этот же набор прогоняется против RPC search_cars / car_facets (Supabase).
 */
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import {
  computeFacets,
  createMemoryCatalog,
  fieldValues,
  filterItems,
  getPath,
  type FilterDef,
} from '@catalog-kit/core';
import { CarSchema, type Car } from './data/schema';
import { createFixtureCars } from './data/fixtures';
import { carFilters, carSorts, SORT_IDS } from './filters.config';
import { POST_LANG, type AppLang } from './i18n/locale';
import { translations } from './i18n/resources';

/** Конфиг как generic-список (у элементов const-кортежа нет «необязательных» полей других видов). */
const defs: readonly FilterDef<Car>[] = carFilters;

const NOW = new Date('2026-12-01T12:00:00Z');
const ctx = { today: '2026-12-01' };
const cars = createFixtureCars(NOW);

/** Достать Zod-схему поля по пути `source.date` (снимая nullable/optional). */
function schemaAt(path: string): z.ZodType | null {
  let cur: z.ZodType = CarSchema;
  for (const key of path.split('.')) {
    let inner: z.ZodType = cur;
    while (inner instanceof z.ZodNullable || inner instanceof z.ZodOptional) inner = inner.unwrap() as z.ZodType;
    if (!(inner instanceof z.ZodObject)) return null;
    const next = (inner.shape as Record<string, z.ZodType | undefined>)[key];
    if (!next) return null;
    cur = next;
  }
  return cur;
}

function baseType(s: z.ZodType): z.ZodType {
  let inner = s;
  while (inner instanceof z.ZodNullable || inner instanceof z.ZodOptional) inner = inner.unwrap() as z.ZodType;
  return inner;
}

/** Вид схемы по def.type (в Zod 4 строковые форматы вроде z.iso.date() — не подкласс ZodString). */
function kindOf(s: z.ZodType | null | undefined): string | null {
  return s ? baseType(s)._zod.def.type : null;
}

const LANGS = Object.keys(translations) as AppLang[];

function dictHas(key: string, lang: AppLang): boolean {
  return typeof getPath(translations[lang], key) === 'string';
}

/** Ключ есть во всех словарях (сообщение об ошибке — с языком). */
function expectInDicts(key: string, langs: readonly AppLang[] = LANGS): void {
  for (const lang of langs) expect(dictHas(key, lang), `${lang}: ${key}`).toBe(true);
}

const fieldsOf = (def: FilterDef<Car>): string[] => (def.kind === 'text' ? [...def.fields] : [def.field]);

describe('fixtures', () => {
  it('are valid Car records with unique ids', () => {
    expect(cars.length).toBeGreaterThanOrEqual(40);
    for (const car of cars) expect(CarSchema.safeParse(car).success, car.id).toBe(true);
    expect(new Set(cars.map((c) => c.id)).size).toBe(cars.length);
  });

  it('are deterministic for the same "now"', () => {
    expect(createFixtureCars(NOW)).toEqual(cars);
  });
});

describe('config ↔ schema', () => {
  it('filter ids are unique and URL-safe', () => {
    const ids = carFilters.map((d) => d.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(/^[a-z_]+$/);
    // ключи URL, занятые не фильтрами
    expect(ids).not.toContain('sort');
    expect(ids).not.toContain('page');
  });

  it.each(defs.map((d) => [d.id, d] as const))('filter "%s": fields exist in Car schema', (_id, def) => {
    for (const f of fieldsOf(def)) expect(schemaAt(f), f).not.toBeNull();
  });

  it.each(defs.map((d) => [d.id, d] as const))('filter "%s": field type fits the filter kind', (_id, def) => {
    const s = schemaAt(def.kind === 'text' ? (def.fields[0] ?? '') : def.field);
    expect(s).not.toBeNull();
    if (!s) return;
    const t = baseType(s);
    switch (def.kind) {
      case 'text':
        for (const f of def.fields) expect(kindOf(schemaAt(f)), f).toBe('string');
        break;
      case 'range':
        expect(kindOf(t), def.field).toBe('number');
        break;
      case 'multi': {
        const k = kindOf(t);
        const el = t instanceof z.ZodArray ? kindOf(t.element as z.ZodType) : null;
        const ok = k === 'string' || k === 'enum' || el === 'string' || el === 'enum';
        expect(ok, def.field).toBe(true);
        break;
      }
      case 'bool':
        if (def.match.op === 'date_gte_today') expect(kindOf(t), def.field).toBe('string');
        else expect(['string', 'enum', 'boolean', 'number']).toContain(kindOf(t));
        break;
    }
  });

  it('dependsOn points to an existing multi filter', () => {
    for (const def of defs) {
      if (def.kind === 'multi' && def.dependsOn) {
        const parent = defs.find((d) => d.id === def.dependsOn);
        expect(parent?.kind, def.id).toBe('multi');
      }
    }
  });

  it('sort fields exist; sort ids are unique', () => {
    for (const s of carSorts) expect(schemaAt(s.field), s.field).not.toBeNull();
    expect(new Set(SORT_IDS).size).toBe(SORT_IDS.length);
  });

  it('every label / unit / option label has an entry in every dictionary', () => {
    for (const def of defs) {
      expectInDicts(def.label);
      if (def.kind === 'range' && def.unit) expectInDicts(def.unit);
      if (def.kind === 'range' && def.alt) expectInDicts(def.alt.unit);
      if (def.kind === 'multi' && def.groups) {
        for (const g of def.groups) expectInDicts(g.label);
        expect(def.otherGroupLabel, `${def.id}: otherGroupLabel`).toBeTruthy();
        if (def.otherGroupLabel) expectInDicts(def.otherGroupLabel);
        const all = def.groups.flatMap((g) => [...g.values]);
        expect(new Set(all).size, `${def.id}: значение в двух группах`).toBe(all.length);
      }
      if (def.kind === 'multi' && def.optionLabels) {
        const s = schemaAt(def.field);
        const b = s ? baseType(s) : null;
        // поле-список (кузов: ['crossover', 'offroad']) — подписи нужны у вариантов элемента
        const t = b instanceof z.ZodArray ? baseType(b.element as z.ZodType) : b;
        // enum — все варианты; свободная строка (штат, повреждение) — то, что бывает в данных и в группах
        const values =
          t instanceof z.ZodEnum
            ? t.options.map(String)
            : [
                ...new Set([
                  ...cars.flatMap((c) => fieldValues(c, def.field)),
                  ...(def.groups ?? []).flatMap((g) => [...g.values]),
                ]),
              ];
        expect(values.length, def.id).toBeGreaterThan(0);
        // values.* — перевод значений из постов: в словаре языка постов он не нужен (значение и есть подпись)
        const langs = def.optionLabels.startsWith('values.') ? LANGS.filter((l) => l !== POST_LANG) : LANGS;
        for (const v of values) expectInDicts(`${def.optionLabels}.${v}`, langs);
      }
    }
    for (const s of carSorts) expectInDicts(s.label);
  });
});

describe('config ↔ engine on fixtures', () => {
  const catalog = createMemoryCatalog(cars, {
    filters: carFilters,
    sorts: carSorts,
    getId: (c) => c.id,
    today: () => ctx.today,
  });

  it.each(defs.filter((d) => d.kind === 'multi').map((d) => [d.id, d] as const))(
    'multi "%s": facet counts == real result sizes, results contain the value',
    (id, def) => {
      // зависимый фильтр проверяем внутри выбранного родителя
      const parentState: Record<string, unknown> = {};
      if (def.dependsOn) {
        const parentValue = catalog.facets({}).multi[def.dependsOn]?.[0]?.value;
        expect(parentValue).toBeDefined();
        parentState[def.dependsOn] = [parentValue];
      }
      const facet = computeFacets(cars, carFilters, parentState, ctx).multi[id] ?? [];
      expect(facet.length, `facet ${id} is empty on fixtures`).toBeGreaterThan(0);
      for (const { value, count } of facet) {
        const res = filterItems(cars, carFilters, { ...parentState, [id]: [value] }, ctx);
        expect(res.length, `${id}=${value}`).toBe(count);
        for (const car of res) expect(fieldValues(car, def.field)).toContain(value);
      }
    },
  );

  it.each(carFilters.filter((d) => d.kind === 'range').map((d) => [d.id, d] as const))(
    'range "%s": bounds come from data, filtering respects them',
    (id, def) => {
      const bounds = catalog.facets({}).range[id];
      expect(bounds?.min).not.toBeNull();
      expect(bounds?.max).not.toBeNull();
      const min = bounds?.min ?? 0;
      const max = bounds?.max ?? 0;
      const mid = Math.round((min + max) / 2);
      const res = filterItems(cars, carFilters, { [id]: { min: mid } }, ctx);
      expect(res.length).toBeGreaterThan(0);
      expect(res.length).toBeLessThan(cars.length);
      for (const car of res) expect(getPath(car, def.field) as number).toBeGreaterThanOrEqual(mid);
      const all = filterItems(cars, carFilters, { [id]: { min, max } }, ctx);
      expect(all.length).toBe(cars.filter((c) => typeof getPath(c, def.field) === 'number').length);
    },
  );

  it.each(carFilters.filter((d) => d.kind === 'bool').map((d) => [d.id, d] as const))(
    'bool "%s": facet == result size, strictly narrows',
    (id) => {
      const count = catalog.facets({}).bool[id];
      const res = filterItems(cars, carFilters, { [id]: true }, ctx);
      expect(res.length).toBe(count);
      expect(res.length).toBeGreaterThan(0);
      expect(res.length).toBeLessThan(cars.length);
    },
  );

  it('text search finds by model, trim and partial VIN', () => {
    const car = cars[0];
    if (!car) throw new Error('no fixtures');
    const vinPart = (car.vin_masked ?? '').slice(0, 6);
    for (const q of [car.model.toLowerCase(), vinPart]) {
      const res = filterItems(cars, carFilters, { q }, ctx);
      expect(res.map((c) => c.id), q).toContain(car.id);
    }
  });

  it('every sort works and puts nulls last', () => {
    for (const s of carSorts) {
      const { items, total } = catalog.search({}, s.id, { offset: 0, limit: 1000 });
      expect(total).toBe(cars.length);
      const values = items.map((c) => getPath(c, s.field));
      const firstNull = values.indexOf(null);
      if (firstNull !== -1) expect(values.slice(firstNull).every((v) => v === null), s.id).toBe(true);
    }
  });

  it('"Ближайший аукцион": upcoming (≥ today) ascending, then past descending, no date last', () => {
    const { items } = catalog.search({}, 'auction_asc', { offset: 0, limit: 1000 });
    const dates = items.map((c) => c.auction_date);
    const upcoming = dates.filter((d): d is string => d !== null && d >= ctx.today);
    const past = dates.filter((d): d is string => d !== null && d < ctx.today);
    expect(upcoming.length, 'fixtures need upcoming auctions').toBeGreaterThan(0);
    expect(past.length, 'fixtures need past auctions').toBeGreaterThan(0);
    // порядок групп: все предстоящие → все прошедшие → без даты
    expect(dates).toEqual([...upcoming, ...past, ...dates.filter((d) => d === null)]);
    expect(upcoming).toEqual(upcoming.toSorted());
    expect(past).toEqual(past.toSorted().reverse());
    expect(dates[0]).toBe(upcoming.toSorted()[0]);
  });

  it('pages of 24 cover everything exactly once', () => {
    const p1 = catalog.search({}, 'newest', { offset: 0, limit: 24 });
    const p2 = catalog.search({}, 'newest', { offset: 24, limit: 24 });
    expect(p1.items).toHaveLength(24);
    expect(new Set([...p1.items, ...p2.items].map((c) => c.id)).size).toBe(cars.length);
  });
});
