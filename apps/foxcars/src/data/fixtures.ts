/**
 * Демо-данные: ~40 ВЫДУМАННЫХ машин (детерминированно, сид фиксирован). Реальных данных FoxCars
 * здесь нет и быть не должно — репо публичный. Фото — SVG-заглушки (градиент + силуэт + «ДЕМО»).
 * Даты считаются от `now`, чтобы в демо всегда были и предстоящие, и прошедшие аукционы.
 */
import { todayIso } from '@catalog-kit/core';
import type { Body, Car, Drive, Fuel, RunDrive, Transmission } from './schema';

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
  float(): number {
    return this.next();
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
 * Справочники (общеизвестные марки/модели; конкретные лоты — выдуманные)
 * --------------------------------------------------------------------------------------------- */

interface ModelSpec {
  make: string;
  model: string;
  body: readonly Body[];
  trims: readonly string[];
  years: readonly [number, number];
  engine: number | null;
  turbo: boolean;
  hp: number | null;
  fuel: Fuel;
  transmission: Transmission;
  drives: readonly Drive[];
  price: readonly [number, number];
}

const MODELS: readonly ModelSpec[] = [
  { make: 'TOYOTA', model: 'CAMRY', body: ['sedan'], trims: ['LE', 'SE', 'XSE'], years: [2018, 2024], engine: 2.5, turbo: false, hp: 203, fuel: 'gasoline', transmission: 'automatic', drives: ['fwd'], price: [6500, 17500] },
  { make: 'TOYOTA', model: 'RAV4', body: ['crossover'], trims: ['LE', 'XLE', 'LIMITED'], years: [2019, 2024], engine: 2.5, turbo: false, hp: 203, fuel: 'gasoline', transmission: 'automatic', drives: ['fwd', 'awd'], price: [8000, 21000] },
  { make: 'TOYOTA', model: 'PRIUS', body: ['hatchback'], trims: ['LE', 'XLE'], years: [2017, 2023], engine: 1.8, turbo: false, hp: 121, fuel: 'hybrid', transmission: 'cvt', drives: ['fwd'], price: [4500, 13000] },
  { make: 'HONDA', model: 'CIVIC', body: ['sedan'], trims: ['LX', 'SPORT', 'EX'], years: [2017, 2024], engine: 2.0, turbo: false, hp: 158, fuel: 'gasoline', transmission: 'cvt', drives: ['fwd'], price: [4000, 14500] },
  { make: 'HONDA', model: 'CR-V', body: ['crossover'], trims: ['EX', 'EX-L', 'TOURING'], years: [2018, 2024], engine: 1.5, turbo: true, hp: 190, fuel: 'gasoline', transmission: 'cvt', drives: ['awd', 'fwd'], price: [7000, 19500] },
  { make: 'FORD', model: 'F-150', body: ['pickup'], trims: ['XLT', 'LARIAT'], years: [2016, 2023], engine: 3.5, turbo: true, hp: 400, fuel: 'gasoline', transmission: 'automatic', drives: ['4wd'], price: [9000, 28000] },
  { make: 'FORD', model: 'MUSTANG', body: ['coupe'], trims: ['ECOBOOST', 'GT'], years: [2016, 2023], engine: 5.0, turbo: false, hp: 450, fuel: 'gasoline', transmission: 'manual', drives: ['rwd'], price: [8500, 24000] },
  { make: 'FORD', model: 'EXPLORER', body: ['crossover'], trims: ['XLT', 'LIMITED'], years: [2018, 2023], engine: 2.3, turbo: true, hp: 300, fuel: 'gasoline', transmission: 'automatic', drives: ['awd', 'rwd'], price: [7500, 20000] },
  { make: 'CHEVROLET', model: 'MALIBU', body: ['sedan'], trims: ['LS', 'LT'], years: [2017, 2023], engine: 1.5, turbo: true, hp: 160, fuel: 'gasoline', transmission: 'cvt', drives: ['fwd'], price: [3500, 11000] },
  { make: 'CHEVROLET', model: 'SILVERADO 1500', body: ['pickup'], trims: ['LT', 'RST'], years: [2016, 2023], engine: 5.3, turbo: false, hp: 355, fuel: 'gasoline', transmission: 'automatic', drives: ['4wd'], price: [10000, 26000] },
  { make: 'BMW', model: 'X5', body: ['crossover'], trims: ['XDRIVE40I', 'SDRIVE40I'], years: [2017, 2023], engine: 3.0, turbo: true, hp: 335, fuel: 'gasoline', transmission: 'automatic', drives: ['awd'], price: [11000, 32000] },
  { make: 'BMW', model: '330I', body: ['sedan'], trims: ['BASE', 'M SPORT'], years: [2018, 2023], engine: 2.0, turbo: true, hp: 255, fuel: 'gasoline', transmission: 'automatic', drives: ['rwd', 'awd'], price: [7000, 19000] },
  { make: 'MERCEDES-BENZ', model: 'GLE', body: ['crossover'], trims: ['350', '450 4MATIC'], years: [2017, 2023], engine: 2.0, turbo: true, hp: 255, fuel: 'gasoline', transmission: 'automatic', drives: ['awd'], price: [10000, 30000] },
  { make: 'MERCEDES-BENZ', model: 'C-CLASS', body: ['sedan'], trims: ['C 300'], years: [2016, 2022], engine: 2.0, turbo: true, hp: 255, fuel: 'gasoline', transmission: 'automatic', drives: ['rwd'], price: [5500, 16000] },
  { make: 'LEXUS', model: 'RX', body: ['crossover'], trims: ['350', '450H'], years: [2017, 2023], engine: 3.5, turbo: false, hp: 295, fuel: 'gasoline', transmission: 'automatic', drives: ['awd', 'fwd'], price: [10500, 27000] },
  { make: 'AUDI', model: 'Q5', body: ['crossover'], trims: ['PREMIUM', 'PREMIUM PLUS'], years: [2018, 2023], engine: 2.0, turbo: true, hp: 261, fuel: 'gasoline', transmission: 'automatic', drives: ['awd'], price: [8500, 22000] },
  { make: 'NISSAN', model: 'ALTIMA', body: ['sedan'], trims: ['S', 'SV', 'SR'], years: [2017, 2023], engine: 2.5, turbo: false, hp: 188, fuel: 'gasoline', transmission: 'cvt', drives: ['fwd', 'awd'], price: [3000, 12000] },
  { make: 'HYUNDAI', model: 'ELANTRA', body: ['sedan'], trims: ['SE', 'SEL'], years: [2018, 2024], engine: 2.0, turbo: false, hp: 147, fuel: 'gasoline', transmission: 'cvt', drives: ['fwd'], price: [3500, 12500] },
  { make: 'KIA', model: 'SPORTAGE', body: ['crossover'], trims: ['LX', 'EX'], years: [2018, 2024], engine: 2.4, turbo: false, hp: 181, fuel: 'gasoline', transmission: 'automatic', drives: ['fwd', 'awd'], price: [4500, 15000] },
  { make: 'TESLA', model: 'MODEL 3', body: ['sedan'], trims: ['STANDARD RANGE', 'LONG RANGE'], years: [2019, 2024], engine: null, turbo: false, hp: null, fuel: 'electric', transmission: 'automatic', drives: ['rwd', 'awd'], price: [9000, 24000] },
  { make: 'TESLA', model: 'MODEL Y', body: ['crossover'], trims: ['LONG RANGE', 'PERFORMANCE'], years: [2020, 2024], engine: null, turbo: false, hp: null, fuel: 'electric', transmission: 'automatic', drives: ['awd'], price: [12000, 29000] },
  { make: 'JEEP', model: 'GRAND CHEROKEE', body: ['crossover', 'offroad'], trims: ['LAREDO', 'LIMITED'], years: [2016, 2023], engine: 3.6, turbo: false, hp: 293, fuel: 'gasoline', transmission: 'automatic', drives: ['4wd'], price: [6000, 21000] },
  { make: 'JEEP', model: 'WRANGLER', body: ['offroad'], trims: ['SPORT', 'SAHARA'], years: [2016, 2023], engine: 3.6, turbo: false, hp: 285, fuel: 'gasoline', transmission: 'manual', drives: ['4wd'], price: [8000, 23000] },
  { make: 'LAND ROVER', model: 'RANGE ROVER SPORT', body: ['offroad'], trims: ['SE', 'HSE'], years: [2016, 2022], engine: 3.0, turbo: true, hp: 395, fuel: 'gasoline', transmission: 'automatic', drives: ['awd'], price: [12000, 35000] },
  { make: 'VOLKSWAGEN', model: 'ATLAS CROSS SPORT', body: ['crossover'], trims: ['SE', 'SEL'], years: [2020, 2024], engine: 2.0, turbo: true, hp: 235, fuel: 'gasoline', transmission: 'automatic', drives: ['awd', 'fwd'], price: [9000, 22000] },
  { make: 'MAZDA', model: 'CX-5', body: ['crossover'], trims: ['SPORT', 'TOURING', 'GRAND TOURING'], years: [2017, 2024], engine: 2.5, turbo: false, hp: 187, fuel: 'gasoline', transmission: 'automatic', drives: ['awd', 'fwd'], price: [5500, 17000] },
  { make: 'SUBARU', model: 'OUTBACK', body: ['wagon'], trims: ['PREMIUM', 'LIMITED'], years: [2017, 2023], engine: 2.5, turbo: false, hp: 182, fuel: 'gasoline', transmission: 'cvt', drives: ['awd'], price: [5000, 16500] },
  { make: 'PORSCHE', model: 'MACAN', body: ['crossover'], trims: ['BASE', 'S'], years: [2017, 2022], engine: 2.0, turbo: true, hp: 261, fuel: 'gasoline', transmission: 'automatic', drives: ['awd'], price: [14000, 33000] },
  { make: 'DODGE', model: 'CHARGER', body: ['sedan'], trims: ['SXT', 'R/T'], years: [2016, 2023], engine: 5.7, turbo: false, hp: 370, fuel: 'gasoline', transmission: 'automatic', drives: ['rwd'], price: [6000, 19000] },
  { make: 'FORD', model: 'ESCAPE', body: ['crossover'], trims: ['SE HYBRID', 'TITANIUM'], years: [2020, 2023], engine: 2.5, turbo: false, hp: 200, fuel: 'plugin_hybrid', transmission: 'cvt', drives: ['fwd'], price: [6500, 16000] },
];

const STATES: readonly (readonly [string, string])[] = [
  ['Техас', 'TX'],
  ['Флорида', 'FL'],
  ['Калифорния', 'CA'],
  ['Нью-Джерси', 'NJ'],
  ['Джорджия', 'GA'],
  ['Иллинойс', 'IL'],
  ['Нью-Йорк', 'NY'],
  ['Пенсильвания', 'PA'],
  ['Огайо', 'OH'],
  ['Аризона', 'AZ'],
  ['Северная Каролина', 'NC'],
];

const TITLE_STATES = ['Texas', 'Florida', 'California', 'New Jersey', 'Georgia', 'Illinois', 'New York'];

const DAMAGE = [
  'передняя часть',
  'задняя часть',
  'левая сторона',
  'правая сторона',
  'крыша',
  'днище',
  'град',
  'затопление',
  'вандализм',
  'подвеска',
] as const;

const TITLE_TYPES: readonly (readonly [string, number])[] = [
  ['SALVAGE', 55],
  ['CLEAR', 25],
  ['REBUILT', 8],
  ['MV-907A', 6],
  ['NON-REPAIRABLE', 6],
];

const RUN_DRIVE_TEXT: Record<RunDrive, string> = {
  runs_drives: 'заводится и передвигается.',
  starts: 'заводится, но не передвигается.',
  no_start: 'не заводится.',
  unknown: 'состояние не проверено.',
};

const FUEL_RU: Record<Fuel, string> = {
  gasoline: 'бензин',
  diesel: 'дизель',
  hybrid: 'гибрид',
  plugin_hybrid: 'плагин-гибрид',
  electric: 'электро',
  flex: 'флекс',
  other: 'другое',
};
const TRANSMISSION_RU: Record<Transmission, string> = {
  automatic: 'автомат',
  manual: 'механика',
  cvt: 'вариатор',
  other: 'другая',
};
const DRIVE_RU: Record<Drive, string> = {
  fwd: 'передний привод',
  rwd: 'задний привод',
  awd: 'полный привод',
  '4wd': '4WD',
};

const VIN_CHARS = 'ABCDEFGHJKLMNPRSTUVWXYZ0123456789';
const MONTHS_RU = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];

/* ------------------------------------------------------------------------------------------------
 * Генерация
 * --------------------------------------------------------------------------------------------- */

const SEED = 20261201;
const FIRST_POST_ID = 1001;
const DAY_MS = 86_400_000;

/** Метаданные заглушек фото: src → подпись и оттенок. */
const photoMeta = new Map<string, { title: string; hue: number; index: number }>();

function addDays(base: Date, days: number): Date {
  return new Date(base.getTime() + days * DAY_MS);
}

function ruDate(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  return `${String(d)} ${MONTHS_RU[(m ?? 1) - 1] ?? ''} ${String(y)}`;
}

function fmtThousands(n: number): string {
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}

/** Детерминированный набор выдуманных машин. `now` задаёт «сегодня» для дат аукционов. */
export function createFixtureCars(now: Date = new Date(), count = 40): Car[] {
  const rng = new Rng(SEED);
  const cars: Car[] = [];

  for (let i = 0; i < count; i++) {
    const spec = MODELS[i % MODELS.length] ?? MODELS[0];
    if (!spec) break;
    const postId = FIRST_POST_ID + i;
    const year = rng.int(spec.years[0], spec.years[1]);
    const trim = rng.chance(0.9) ? rng.pick(spec.trims) : null;
    const age = 2026 - year;
    const priceMissing = i === 7;
    const price = priceMissing ? null : Math.round(rng.int(spec.price[0], spec.price[1]) / 100) * 100;
    const mileage = i === 13 ? null : Math.round((age * rng.int(7000, 15000) + rng.int(500, 9000)) / 100) * 100;
    const drive = rng.pick(spec.drives);
    const runDrive = rng.weighted<RunDrive>([
      ['runs_drives', 55],
      ['starts', 25],
      ['no_start', 15],
      ['unknown', 5],
    ]);
    const keys = rng.chance(0.85);
    const airbags = rng.weighted<boolean | null>([
      [false, 60],
      [true, 35],
      [null, 5],
    ]);
    const damageCount = rng.int(1, 3);
    const damage = [...new Set(Array.from({ length: damageCount }, () => rng.pick(DAMAGE)))];
    const titleType = rng.weighted(TITLE_TYPES);
    const titleState = rng.pick(TITLE_STATES);
    const titleNote = titleType === 'SALVAGE' && rng.chance(0.4) ? 'отметка BRANDED IF REBUILT' : null;
    const [stateRu, stateCode] = i === 21 ? (['Пуэрто-Рико', 'PR'] as const) : rng.pick(STATES);
    const auctionOffset = rng.int(-6, 21);
    const auctionDate = i === 30 ? null : todayIso(addDays(now, auctionOffset));
    const postDate = addDays(now, -(i * 0.6 + rng.float() * 0.5));
    const vin = `${Array.from({ length: 11 }, () => VIN_CHARS.charAt(rng.int(0, VIN_CHARS.length - 1))).join('')}******`;
    const seller = rng.weighted([
      ['страховая компания', 70],
      ['лизинговая компания', 15],
      ['дилер', 15],
    ] as const);
    const photosCount = rng.int(3, 8);
    const hue = rng.int(0, 359);

    const title = [year, spec.make, spec.model, trim].filter(Boolean).join(' ');
    const photos = Array.from({ length: photosCount }, (_, p) => {
      const src = `demo/${String(postId)}/${String(p + 1).padStart(2, '0')}`;
      photoMeta.set(src, { title, hue, index: p });
      return { position: p, src, w: 1200, h: 1256 };
    });

    const flags: string[] = [];
    if (priceMissing) flags.push('price_missing');
    const stateCodeValid = stateCode !== 'PR';
    if (!stateCodeValid) flags.push('state_code_unknown');

    const engineLine = [
      spec.engine !== null ? `${String(spec.engine).replace('.', ',')} л${spec.turbo ? ' турбо' : ''}` : null,
      spec.hp !== null ? `${String(spec.hp)} л.с.` : null,
      FUEL_RU[spec.fuel],
      TRANSMISSION_RU[spec.transmission],
      DRIVE_RU[drive],
    ]
      .filter(Boolean)
      .join(' · ');

    const rawText = [
      title,
      price !== null
        ? `Цена аукциона (Buy Now): $${fmtThousands(price)}. Комиссия аукциона, наша комиссия и доставка оплачиваются отдельно.`
        : 'Цена аукциона: по запросу.',
      mileage !== null ? `Пробег: ${fmtThousands(mileage)} миль (фактический).` : 'Пробег: не указан.',
      `${engineLine}.`,
      '',
      trim ? `Комплектация: ${trim}.` : null,
      `Run & Drive: ${RUN_DRIVE_TEXT[runDrive]} ${keys ? 'Ключ есть.' : 'Ключа нет.'}`,
      airbags === null ? null : airbags ? 'Подушки безопасности сработали.' : 'Подушки безопасности целы.',
      `Повреждения: ${damage.join(', ')}.`,
      `Документ: ${titleType} (${titleState})${titleNote ? `; ${titleNote}` : ''}.`,
      `Продавец: ${seller}.`,
      `Штат: ${stateRu}.`,
      auctionDate ? `Дата аукциона: ${ruDate(auctionDate)}.` : null,
      `VIN: ${vin}`,
      '',
      'ДЕМО-ДАННЫЕ: машина выдумана для показа интерфейса.',
    ]
      .filter((l) => l !== null)
      .join('\n');

    cars.push({
      id: `fc-${String(postId)}`,
      source: {
        post_id: postId,
        date: postDate.toISOString(),
        edit_date: rng.chance(0.15) ? addDays(postDate, 0.2).toISOString() : null,
        url: `https://example.com/demo/${String(postId)}`,
      },
      title,
      year,
      make: spec.make,
      model: spec.model,
      trim,
      body: [...spec.body],
      price_usd: price,
      mileage_mi: mileage,
      mileage_actual: mileage === null ? null : rng.chance(0.9),
      engine_l: spec.engine,
      turbo: spec.engine === null ? null : spec.turbo,
      power_hp: spec.hp,
      fuel: spec.fuel,
      transmission: spec.transmission,
      drive,
      run_drive: runDrive,
      run_drive_text: `${RUN_DRIVE_TEXT[runDrive]} ${keys ? 'Ключ есть.' : 'Ключа нет.'}`,
      keys,
      airbags_deployed: airbags,
      damage,
      title_type: titleType,
      title_state: titleState,
      title_note: titleNote,
      seller,
      state: stateRu,
      state_code: stateCodeValid ? stateCode : null,
      auction_date: auctionDate,
      vin_masked: vin,
      media: { video: null, photos },
      flags,
      raw_text: rawText,
    });
  }
  return cars;
}

/* ------------------------------------------------------------------------------------------------
 * SVG-заглушки вместо фото
 * --------------------------------------------------------------------------------------------- */

const svgCache = new Map<string, string>();

function escapeXml(s: string): string {
  return s.replace(/[<>&'"]/g, (c) => `&#${String(c.charCodeAt(0))};`);
}

const CAR_BODY =
  'M40 196 Q44 166 82 156 L140 146 Q170 110 212 104 L282 104 Q312 106 338 140 L362 150 Q382 156 384 180 L384 198 Q384 210 372 210 L332 210 A32 32 0 0 0 268 210 L152 210 A32 32 0 0 0 88 210 L52 210 Q40 210 40 198 Z';
const CAR_WINDOWS = 'M152 146 Q176 116 212 113 L246 113 L246 146 Z M256 113 L282 113 Q306 116 324 146 L256 146 Z';

/** data:-URL SVG 400×300 (4:3). Размер на заглушку не влияет — SVG векторный. */
export function fixturePhotoUrl(src: string, _size: 400 | 1080): string {
  const hit = svgCache.get(src);
  if (hit) return hit;
  const meta = photoMeta.get(src) ?? { title: 'DEMO', hue: 30, index: 0 };
  const h1 = (meta.hue + meta.index * 18) % 360;
  const h2 = (h1 + 40) % 360;
  const mirror = meta.index % 2 === 1;
  const title = escapeXml(meta.title.length > 34 ? `${meta.title.slice(0, 33)}…` : meta.title);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300" width="400" height="300">
<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="hsl(${String(h1)} 45% 78%)"/><stop offset="1" stop-color="hsl(${String(h2)} 40% 58%)"/></linearGradient></defs>
<rect width="400" height="300" fill="url(#g)"/>
<ellipse cx="212" cy="236" rx="170" ry="10" fill="rgba(15,23,42,.18)"/>
<g transform="translate(0 6)${mirror ? ' translate(424 0) scale(-1 1)' : ''}">
<path d="${CAR_BODY}" fill="rgba(15,23,42,.78)"/>
<path d="${CAR_WINDOWS}" fill="rgba(255,255,255,.35)"/>
<circle cx="120" cy="210" r="24" fill="#0f172a"/><circle cx="120" cy="210" r="10" fill="#94a3b8"/>
<circle cx="300" cy="210" r="24" fill="#0f172a"/><circle cx="300" cy="210" r="10" fill="#94a3b8"/>
</g>
<rect x="318" y="14" width="68" height="24" rx="12" fill="rgba(15,23,42,.7)"/>
<text x="352" y="31" font-family="system-ui,sans-serif" font-size="12" font-weight="700" fill="#fff" text-anchor="middle">DEMO</text>
<text x="20" y="282" font-family="system-ui,sans-serif" font-size="16" font-weight="600" fill="rgba(15,23,42,.85)">${title}</text>
<text x="20" y="40" font-family="system-ui,sans-serif" font-size="13" fill="rgba(15,23,42,.7)">${String(meta.index + 1)}</text>
</svg>`;
  const url = `data:image/svg+xml,${encodeURIComponent(svg)}`;
  svgCache.set(src, url);
  return url;
}
