/**
 * Демо-данные: 30 ВЫДУМАННЫХ квартир (детерминированно, сид фиксирован). Реальных объявлений риелтора здесь нет и быть
 * не должно — репо публичный: улицы выдуманы («Виноградная», «Платановая»…), фото — SVG-заглушки («DEMO»).
 * Районы — настоящие (общеизвестная география, как в миграции справочника); курс — из контракта.
 */
import type { PhotoSize } from '@catalog-kit/core/data';
import { indexDistricts, toListing, type Listing } from './listing';
import { createMemorySource, type LoadedSource } from './repo';
import { LOCAL_FX_RATE } from './constants';
import type { DistrictRow, I18nText, ListingRow, Renovation } from './schema';

/* ------------------------------------------------------------------------------------------------
 * Детерминированный генератор (mulberry32)
 * --------------------------------------------------------------------------------------------- */

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

class Rng {
  private readonly next: () => number;
  constructor(seed: number) {
    this.next = mulberry32(seed);
  }
  int(min: number, max: number): number {
    return min + Math.floor(this.next() * (max - min + 1));
  }
  pick<T>(xs: readonly T[]): T {
    const x = xs[Math.floor(this.next() * xs.length)];
    if (x === undefined) throw new Error('pick from empty list');
    return x;
  }
  weighted<T>(pairs: readonly (readonly [T, number])[]): T {
    const total = pairs.reduce((s, [, w]) => s + w, 0);
    let r = this.next() * total;
    for (const [v, w] of pairs) {
      r -= w;
      if (r <= 0) return v;
    }
    const last = pairs.at(-1);
    if (!last) throw new Error('weighted from empty list');
    return last[0];
  }
  chance(p: number): boolean {
    return this.next() < p;
  }
}

/* ------------------------------------------------------------------------------------------------
 * Справочник районов (как в supabase/migrations/…_reference_data.sql) и выдуманные улицы
 * --------------------------------------------------------------------------------------------- */

const d = (
  slug: string,
  parent_slug: string | null,
  name: I18nText,
  lat: number,
  lng: number,
  sort_order: number,
): DistrictRow => ({ slug, parent_slug, name, lat, lng, sort_order });

export const FIXTURE_DISTRICTS: readonly DistrictRow[] = [
  d('mtatsminda', null, { ru: 'Мтацминда', en: 'Mtatsminda', ka: 'მთაწმინდა' }, 41.695, 44.793, 10),
  d('vake', null, { ru: 'Ваке', en: 'Vake', ka: 'ვაკე' }, 41.7085, 44.759, 20),
  d('saburtalo', null, { ru: 'Сабуртало', en: 'Saburtalo', ka: 'საბურთალო' }, 41.728, 44.756, 30),
  d('vazha-pshavela', 'saburtalo', { ru: 'Важа-Пшавела', en: 'Vazha-Pshavela', ka: 'ვაჟა-ფშაველა' }, 41.723, 44.741, 31),
  d('chughureti', null, { ru: 'Чугурети', en: 'Chughureti', ka: 'ჩუღურეთი' }, 41.712, 44.802, 40),
  d('krtsanisi', null, { ru: 'Крцаниси', en: 'Krtsanisi', ka: 'კრწანისი' }, 41.676, 44.82, 50),
  d('isani', null, { ru: 'Исани', en: 'Isani', ka: 'ისანი' }, 41.69, 44.835, 60),
  d('samgori', null, { ru: 'Самгори', en: 'Samgori', ka: 'სამგორი' }, 41.697, 44.87, 70),
  d('didube', null, { ru: 'Дидубе', en: 'Didube', ka: 'დიდუბე' }, 41.75, 44.78, 80),
  d('nadzaladevi', null, { ru: 'Надзаладеви', en: 'Nadzaladevi', ka: 'ნაძალადევი' }, 41.748, 44.795, 90),
  d('sanzona', 'nadzaladevi', { ru: 'Санзона', en: 'Sanzona', ka: 'სანზონა' }, 41.77, 44.778, 91),
  d('gldani', null, { ru: 'Глдани', en: 'Gldani', ka: 'გლდანი' }, 41.792, 44.818, 100),
];

/** Улицы ВЫДУМАНЫ (нарицательные названия): ru — «ул. X, N», en — «N X St», ka — «X ქ. N». */
const STREETS: readonly { ru: string; en: string; ka: string }[] = [
  { ru: 'ул. Виноградная', en: 'Vine St', ka: 'ვაზის ქ.' },
  { ru: 'ул. Садовая', en: 'Garden St', ka: 'ბაღის ქ.' },
  { ru: 'ул. Липовая', en: 'Linden St', ka: 'ცაცხვის ქ.' },
  { ru: 'ул. Платановая', en: 'Plane Tree St', ka: 'ჭადრის ქ.' },
  { ru: 'ул. Инжирная', en: 'Fig St', ka: 'ლეღვის ქ.' },
  { ru: 'ул. Гранатовая', en: 'Pomegranate St', ka: 'ბროწეულის ქ.' },
  { ru: 'ул. Ореховая', en: 'Walnut St', ka: 'კაკლის ქ.' },
  { ru: 'ул. Кипарисовая', en: 'Cypress St', ka: 'კვიპაროსის ქ.' },
  { ru: 'пр. Нагорный', en: 'Hillside Ave', ka: 'მთისძირის გამზ.' },
  { ru: 'ул. Солнечная', en: 'Sunny St', ka: 'მზიანი ქ.' },
];

function address(rng: Rng): I18nText {
  const s = rng.pick(STREETS);
  const n = String(rng.int(1, 64));
  return { ru: `${s.ru}, ${n}`, en: `${n} ${s.en}`, ka: `${s.ka} ${n}` };
}

/* ------------------------------------------------------------------------------------------------
 * Тексты описаний (шаблоны без склонения названий районов)
 * --------------------------------------------------------------------------------------------- */

const KIND: Record<number, I18nText> = {
  0: { ru: 'Студия', en: 'Studio', ka: 'სტუდიო' },
  1: { ru: 'Квартира с одной спальней', en: 'One-bedroom flat', ka: '1 საძინებლიანი ბინა' },
  2: { ru: 'Квартира с двумя спальнями', en: 'Two-bedroom flat', ka: '2 საძინებლიანი ბინა' },
  3: { ru: 'Квартира с тремя спальнями', en: 'Three-bedroom flat', ka: '3 საძინებლიანი ბინა' },
  4: { ru: 'Квартира с четырьмя спальнями', en: 'Four-bedroom flat', ka: '4 საძინებლიანი ბინა' },
};

const RENO_TEXT: Record<Renovation, I18nText> = {
  new: { ru: 'Новый ремонт.', en: 'Newly renovated.', ka: 'ახალი რემონტი.' },
  old: { ru: 'Старый ремонт.', en: 'Older renovation.', ka: 'ძველი რემონტი.' },
  needs_repair: { ru: 'Требует ремонта.', en: 'Needs renovation.', ka: 'სარემონტო.' },
  white_frame: { ru: 'Белый каркас.', en: 'White frame.', ka: 'თეთრი კარკასი.' },
  black_frame: { ru: 'Чёрный каркас.', en: 'Black frame.', ka: 'შავი კარკასი.' },
  green_frame: { ru: 'Зелёный каркас.', en: 'Green frame.', ka: 'მწვანე კარკასი.' },
};

function description(row: Omit<ListingRow, 'description'>, district: DistrictRow): I18nText {
  const kind = KIND[Math.min(4, row.bedrooms)] ?? KIND[1];
  if (!kind) throw new Error('KIND');
  const area = row.area_m2 === null ? null : String(row.area_m2);
  const floor = row.floor !== null && row.floors_total !== null ? [row.floor, row.floors_total] : null;
  const reno = row.renovation ? RENO_TEXT[row.renovation] : null;
  const noFee = row.commission_pct === 0;
  const pets = row.pets_allowed === true;
  const join = (parts: (string | null | false)[]) => parts.filter((p): p is string => Boolean(p)).join(' ');
  return {
    en: join([
      `${kind.en} in ${district.name.en}${area ? `, ${area} m²` : ''}${floor ? `, floor ${String(floor[0])} of ${String(floor[1])}` : ''}.`,
      reno?.en ?? null,
      pets && 'Pets welcome.',
      `Long-term rent${noFee ? ', no commission' : ''}.`,
    ]),
    ru: join([
      `${kind.ru}, район ${district.name.ru}${area ? `, ${area} м²` : ''}${floor ? `, этаж ${String(floor[0])} из ${String(floor[1])}` : ''}.`,
      reno?.ru ?? null,
      pets && 'Можно с животными.',
      `Долгосрочная аренда${noFee ? ', без комиссии' : ''}.`,
    ]),
    ka: join([
      `${kind.ka}, რაიონი — ${district.name.ka}.`,
      area ? `ფართი — ${area} მ².` : null,
      floor ? `სართული — ${String(floor[0])}/${String(floor[1])}.` : null,
      reno?.ka ?? null,
      pets && 'შინაური ცხოველები დაშვებულია.',
      `გრძელვადიანი ქირა${noFee ? ', საკომისიოს გარეშე' : ''}.`,
    ]),
  };
}

/* ------------------------------------------------------------------------------------------------
 * Генерация
 * --------------------------------------------------------------------------------------------- */

const DISTRICT_WEIGHTS: readonly (readonly [string, number])[] = [
  ['vake', 5],
  ['saburtalo', 5],
  ['vazha-pshavela', 3],
  ['mtatsminda', 4],
  ['didube', 3],
  ['sanzona', 2],
  ['nadzaladevi', 1],
  ['chughureti', 2],
  ['krtsanisi', 1],
  ['isani', 2],
  ['samgori', 1],
  ['gldani', 1],
];

/**
 * Разброс точек вокруг центра района (± градусы широты, долготы): квартиры ложатся внутри своего района, а не кучей
 * в центре и не за рекой. Размеры — на глаз по карте города (Ваке вытянут вдоль проспекта, Санзона — маленькая).
 */
const SPREAD: Readonly<Record<string, readonly [number, number]>> = {
  mtatsminda: [0.004, 0.006],
  vake: [0.004, 0.011],
  saburtalo: [0.007, 0.009],
  'vazha-pshavela': [0.003, 0.006],
  chughureti: [0.006, 0.003],
  krtsanisi: [0.004, 0.006],
  isani: [0.005, 0.007],
  samgori: [0.006, 0.01],
  didube: [0.005, 0.005],
  nadzaladevi: [0.005, 0.004],
  sanzona: [0.003, 0.004],
  gldani: [0.006, 0.006],
};

/** Радиус «примерного» адреса: дом найден — 150–250 м, только квартал — до 400 м. */
const APPROX_RADII = [150, 200, 250, 300, 400] as const;

/**
 * Две квартиры в ОДНОЙ точке — как в канале (дом найден геокодером, объявлений в нём два): кластер на карте не
 * разделить приближением, по нажатию он показывает список. Точка — в Ваке; e2e держит копию (e2e/helpers.ts).
 */
export const FIXTURE_SAME_SPOT = { district: 'vake', lat: 41.7091, lng: 44.7618, radius: 150 } as const;

/** Цена $/мес и площадь по числу спален (в духе рынка Тбилиси, не данные риелтора). */
const BY_BEDS: Record<number, { price: [number, number]; area: [number, number] }> = {
  0: { price: [350, 550], area: [24, 38] },
  1: { price: [400, 900], area: [38, 62] },
  2: { price: [650, 1500], area: [55, 95] },
  3: { price: [1000, 2200], area: [80, 135] },
  4: { price: [1800, 3500], area: [115, 210] },
};

const FIRST_ID = 3101;
const NEWEST = Date.parse('2026-12-05T10:00:00Z');

/** ISO как у PostgREST: `2026-12-05T10:00:00+00:00`. */
function pgTimestamp(ms: number): string {
  return new Date(ms).toISOString().replace(/\.\d{3}Z$/, '+00:00');
}

export function createFixtureRows(count = 30, seed = 20261207): ListingRow[] {
  const rng = new Rng(seed);
  const index = indexDistricts(FIXTURE_DISTRICTS);
  const rows: ListingRow[] = [];
  let ts = NEWEST;
  for (let i = 0; i < count; i++) {
    const id = FIRST_ID + count - 1 - i; // новые сверху — и номера по убыванию, как в канале
    const district = index.get(rng.weighted(DISTRICT_WEIGHTS));
    if (!district) throw new Error('district');
    const bedrooms = rng.weighted([
      [0, 1],
      [1, 4],
      [2, 3],
      [3, 2],
      [4, 1],
    ] as const);
    const spec = BY_BEDS[bedrooms];
    if (!spec) throw new Error('beds');
    const price = Math.round(rng.int(spec.price[0], spec.price[1]) / 50) * 50;
    const area = rng.chance(0.08) ? null : rng.int(spec.area[0], spec.area[1]) + (rng.chance(0.25) ? 0.5 : 0);
    const floorsTotal = rng.chance(0.1) ? null : rng.int(3, 25);
    const floor = floorsTotal === null ? null : rng.int(1, floorsTotal);
    const [spreadLat, spreadLng] = SPREAD[district.slug] ?? [0.004, 0.005];
    // по одному вызову генератора на координату, как раньше: остальные поля фикстур не сдвигаются
    const lat = Math.round((district.lat + (rng.int(-1000, 1000) / 1000) * spreadLat) * 1e5) / 1e5;
    const lng = Math.round((district.lng + (rng.int(-1000, 1000) / 1000) * spreadLng) * 1e5) / 1e5;
    const exact = rng.chance(0.4);
    const photos = rng.int(i % 9 === 4 ? 1 : 3, 8);
    const base: Omit<ListingRow, 'description'> = {
      id,
      deal_type: 'long_term_rent',
      price_usd: price,
      bedrooms,
      area_m2: area,
      floor,
      floors_total: floorsTotal,
      district: district.slug,
      address: address(rng),
      lat,
      lng,
      location_precision: exact ? 'exact' : 'approximate',
      location_radius_m: exact ? null : rng.pick(APPROX_RADII),
      renovation: rng.weighted<Renovation | null>([
        ['new', 9],
        ['old', 5],
        ['needs_repair', 2],
        [null, 4],
      ]),
      new_building: rng.weighted<boolean | null>([
        [true, 10],
        [false, 7],
        [null, 3],
      ]),
      pets_allowed: rng.weighted<boolean | null>([
        [true, 3],
        [false, 3],
        [null, 4],
      ]),
      parking: rng.weighted<boolean | null>([
        [true, 4],
        [false, 3],
        [null, 3],
      ]),
      min_term_months: rng.weighted<number | null>([
        [null, 6],
        [6, 2],
        [12, 2],
      ]),
      commission_pct: rng.weighted<number | null>([
        [0, 7],
        [50, 2],
        [null, 1],
      ]),
      listed_at: pgTimestamp(ts),
      listing_photos: Array.from({ length: photos }, (_, p) => {
        const portrait = p % 3 === 2;
        return {
          position: p,
          path: `${String(id)}/${String(p + 1).padStart(2, '0')}`,
          w: portrait ? 810 : 1080,
          h: portrait ? 1080 : 810,
        };
      }),
    };
    rows.push({ ...base, description: description(base, district) });
    ts -= rng.int(5, 20) * 3600_000;
  }
  placeSameSpot(rows);
  return rows;
}

/** Первые две квартиры района FIXTURE_SAME_SPOT — в одну точку, обе «примерно» (генератор не трогаем). */
function placeSameSpot(rows: ListingRow[]): void {
  const pair = rows.filter((r) => r.district === FIXTURE_SAME_SPOT.district).slice(0, 2);
  if (pair.length < 2) return;
  for (const r of pair) {
    r.lat = FIXTURE_SAME_SPOT.lat;
    r.lng = FIXTURE_SAME_SPOT.lng;
    r.location_precision = 'approximate';
    r.location_radius_m = FIXTURE_SAME_SPOT.radius;
  }
}

export function createFixtureListings(): Listing[] {
  const index = indexDistricts(FIXTURE_DISTRICTS);
  return createFixtureRows().map((r) => toListing(r, index));
}

/* ------------------------------------------------------------------------------------------------
 * Фото-заглушки: SVG «комната» (стена, пол, окно, диван) + «DEMO» (номер кадра показывает счётчик галереи)
 * --------------------------------------------------------------------------------------------- */

const svgCache = new Map<string, string>();

export function fixturePhotoUrl(src: string, _size: PhotoSize): string {
  const hit = svgCache.get(src);
  if (hit) return hit;
  const [idPart = '0', nPart = '1'] = src.split('/');
  const id = Number(idPart);
  const n = Number(nPart);
  const portrait = n % 3 === 0;
  const [w, h] = portrait ? [300, 400] : [400, 300];
  const hue = (id * 47 + n * 23) % 360;
  const floorY = Math.round(h * 0.72);
  const win = { x: Math.round(w * 0.56), y: Math.round(h * 0.16), w: Math.round(w * 0.3), h: Math.round(h * 0.34) };
  const sofa = { x: Math.round(w * 0.1), y: floorY - 46, w: Math.round(w * 0.42) };
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${String(w)} ${String(h)}" width="${String(w)}" height="${String(h)}">
<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="hsl(${String(hue)} 32% 86%)"/><stop offset="1" stop-color="hsl(${String(hue)} 26% 74%)"/></linearGradient></defs>
<rect width="${String(w)}" height="${String(h)}" fill="url(#g)"/>
<rect y="${String(floorY)}" width="${String(w)}" height="${String(h - floorY)}" fill="hsl(28 30% 52%)"/>
<rect x="${String(win.x)}" y="${String(win.y)}" width="${String(win.w)}" height="${String(win.h)}" rx="4" fill="hsl(205 60% 86%)" stroke="#fff" stroke-width="6"/>
<path d="M${String(win.x + win.w / 2)} ${String(win.y)}v${String(win.h)}" stroke="#fff" stroke-width="4"/>
<rect x="${String(sofa.x)}" y="${String(sofa.y)}" width="${String(sofa.w)}" height="40" rx="10" fill="hsl(${String((hue + 180) % 360)} 22% 40%)"/>
<rect x="${String(sofa.x - 6)}" y="${String(sofa.y + 12)}" width="16" height="34" rx="6" fill="hsl(${String((hue + 180) % 360)} 22% 34%)"/>
<rect x="${String(sofa.x + sofa.w - 10)}" y="${String(sofa.y + 12)}" width="16" height="34" rx="6" fill="hsl(${String((hue + 180) % 360)} 22% 34%)"/>
<rect x="${String(w - 76)}" y="14" width="62" height="24" rx="12" fill="rgba(43,36,32,.7)"/>
<text x="${String(w - 45)}" y="31" font-family="system-ui,sans-serif" font-size="12" font-weight="700" fill="#fff" text-anchor="middle">DEMO</text>
</svg>`;
  const url = `data:image/svg+xml,${encodeURIComponent(svg)}`;
  svgCache.set(src, url);
  return url;
}

/** Источник «фикстуры»: выдуманные квартиры + настоящий справочник районов + курс из контракта. */
export function createFixtureSource(): LoadedSource {
  return createMemorySource(
    createFixtureListings(),
    { districts: [...FIXTURE_DISTRICTS], fx: LOCAL_FX_RATE },
    { source: 'fixtures', demo: true, photoUrl: fixturePhotoUrl },
  );
}
