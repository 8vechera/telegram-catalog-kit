/**
 * Zod-схема данных FoxCars — строго по apps/foxcars/DATA-CONTRACT.md (schema_version 1).
 *
 * Файл самодостаточный (импортирует только zod): его запускает и Vite, и Node напрямую
 * (`node scripts/gen-schema.ts` → apps/foxcars/schema/cars.schema.json).
 */
import { z } from 'zod';

export const FUELS = ['gasoline', 'diesel', 'hybrid', 'plugin_hybrid', 'electric', 'flex', 'other'] as const;
export const TRANSMISSIONS = ['automatic', 'manual', 'cvt', 'other'] as const;
export const DRIVES = ['awd', '4wd', 'fwd', 'rwd'] as const;
export const RUN_DRIVE = ['runs_drives', 'starts', 'no_start', 'unknown'] as const;
/**
 * Кузов — по частичному VIN (NHTSA vPIC), в постах его нет. vPIC не отличает кроссовер от
 * внедорожника: offroad (рамные + Defender/Discovery/Range Rover) — списком в tools/fcimport/vpic.py.
 */
export const BODIES = [
  'sedan',
  'hatchback',
  'wagon',
  'crossover',
  'offroad',
  'coupe',
  'convertible',
  'pickup',
  'minivan',
  'van',
  'other',
] as const;

export type Fuel = (typeof FUELS)[number];
export type Body = (typeof BODIES)[number];
export type Transmission = (typeof TRANSMISSIONS)[number];
export type Drive = (typeof DRIVES)[number];
export type RunDrive = (typeof RUN_DRIVE)[number];

/** ISO 8601 дата-время: `2026-12-02T01:00:00Z`, `…+00:00`, допускаем и без зоны. */
const isoDateTime = z.iso.datetime({ offset: true, local: true });

/** Путь внутри `_import/` (используется в URL) — без `..`, без обратных слэшей и протоколов. */
const importPath = z
  .string()
  .regex(/^[A-Za-z0-9_\-./]+$/, 'только латиница, цифры, _ - . /')
  .refine((s) => !s.split('/').includes('..') && !s.startsWith('/'), 'путь не должен выходить из _import/');

const nullableString = z.string().nullable();

export const CarSourceSchema = z.object({
  post_id: z.int().positive(),
  date: isoDateTime,
  edit_date: isoDateTime.nullable(),
  url: z.url({ protocol: /^https$/ }),
});

export const CarVideoSchema = z.object({
  file: importPath.describe('путь относительно _import/: videos/<post_id>.mp4'),
  duration_s: z.number().nonnegative(),
  w: z.int().positive(),
  h: z.int().positive(),
  size_bytes: z.int().nonnegative(),
});

export const CarPhotoSchema = z.object({
  position: z.int().nonnegative().describe('0 = обложка'),
  src: importPath.describe('photos/<post_id>/NN без суффикса; файлы NN-400.webp и NN-1080.webp'),
  w: z.int().positive(),
  h: z.int().positive(),
});

export const CarSchema = z
  .object({
    id: z.string().regex(/^fc-\d+$/, 'fc-<post_id>'),
    source: CarSourceSchema,
    title: z.string().min(1).describe('первая строка поста как есть'),
    year: z.int().min(1900).max(2100),
    make: z.string().min(1).describe('ВЕРХНИЙ регистр как в постах: TOYOTA, MERCEDES-BENZ, LAND ROVER'),
    model: z.string().min(1).describe('заголовок минус год, марка и комплектация: CAMRY, ATLAS CROSS SPORT'),
    trim: nullableString,
    body: z
      .array(z.enum(BODIES))
      .describe(
        'типы кузова по первым 11 знакам VIN (NHTSA vPIC) — единственное поле не из текста поста; обычно один, Grand Cherokee — кроссовер и внедорожник; [] — неизвестно',
      ),
    price_usd: z.int().nonnegative().nullable().describe('Buy Now, целые доллары'),
    mileage_mi: z.int().nonnegative().nullable(),
    mileage_actual: z.boolean().nullable(),
    engine_l: z.number().positive().nullable(),
    turbo: z.boolean().nullable(),
    power_hp: z.int().positive().nullable(),
    fuel: z.enum(FUELS).nullable(),
    transmission: z.enum(TRANSMISSIONS).nullable(),
    drive: z.enum(DRIVES).nullable(),
    run_drive: z.enum(RUN_DRIVE).nullable(),
    run_drive_text: nullableString,
    keys: z.boolean().nullable(),
    airbags_deployed: z.boolean().nullable().describe('true — сработали, false — целы'),
    damage: z.array(z.string().min(1)).describe('части через запятую, по-русски как в посте'),
    title_type: nullableString.describe('SALVAGE, CLEAR, MV-907A, …'),
    title_state: nullableString,
    title_note: nullableString,
    seller: nullableString,
    state: nullableString.describe('штат по-русски как в посте'),
    state_code: z
      .string()
      .regex(/^[A-Z]{2}$/)
      .nullable(),
    auction_date: z.iso.date().nullable().describe('YYYY-MM-DD; «аукцион прошёл» считает фронт'),
    vin_masked: nullableString.describe('частичный VIN со звёздочками — не уникален'),
    media: z.object({
      video: CarVideoSchema.nullable(),
      photos: z.array(CarPhotoSchema),
    }),
    flags: z.array(z.string()),
    raw_text: z.string(),
  })
  .meta({ title: 'Car', description: 'Лот FoxCars (один пост канала = один лот)' });

export type Car = z.infer<typeof CarSchema>;
export type CarPhoto = z.infer<typeof CarPhotoSchema>;
export type CarVideo = z.infer<typeof CarVideoSchema>;

export const CarsSourceInfoSchema = z.object({
  channel: z.string().min(1),
  from_post: z.int().nonnegative(),
  to_post: z.int().nonnegative(),
});

export const SkippedSchema = z.object({ post_id: z.int(), reason: z.string() });

const rootShape = {
  schema_version: z.literal(1),
  generated_at: isoDateTime,
  source: CarsSourceInfoSchema,
  skipped: z.array(SkippedSchema),
};

/** Корень cars.json — полная проверка (для JSON Schema и тестов). */
export const CarsFileSchema = z
  .object({ ...rootShape, cars: z.array(CarSchema) })
  .meta({ title: 'FoxCars cars.json', description: 'Результат разбора канала FoxCars (DATA-CONTRACT.md)' });

/**
 * Корень cars.json для загрузки в приложение: машины проверяем по одной (невалидная запись
 * пишется в консоль и пропускается, каталог не падает).
 */
export const CarsEnvelopeSchema = z.object({ ...rootShape, cars: z.array(z.unknown()) });

export type CarsFile = z.infer<typeof CarsFileSchema>;
export type CarsEnvelope = z.infer<typeof CarsEnvelopeSchema>;

/** JSON Schema для cars.json (draft 2020-12) — её сверяет и тест, и пишет скрипт. */
export function buildCarsJsonSchema(): Record<string, unknown> {
  const schema = z.toJSONSchema(CarsFileSchema, { target: 'draft-2020-12', io: 'output' });
  return { $id: 'https://catalog-kit.local/foxcars/cars.schema.json', ...schema };
}
