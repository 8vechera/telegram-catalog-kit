import { describe, expect, it } from 'vitest';
import committedSchema from '../../schema/cars.schema.json';
import { createFixtureCars } from './fixtures';
import { validateCars, validateCarsChunked } from './validate';
import { buildCarsJsonSchema, CarSchema, CarsEnvelopeSchema, CarsFileSchema, type Car } from './schema';

const [sample] = createFixtureCars(new Date('2026-12-01T12:00:00Z'));
if (!sample) throw new Error('fixtures are empty');

function withPatch(patch: Record<string, unknown>): Record<string, unknown> {
  return { ...(sample as unknown as Record<string, unknown>), ...patch };
}

describe('Car schema (DATA-CONTRACT.md)', () => {
  it('accepts the contract example shape', () => {
    const example: Car = {
      id: 'fc-29928',
      source: {
        post_id: 29928,
        date: '2026-11-30T10:00:00+00:00',
        edit_date: null,
        url: 'https://t.me/FoxCars_katalog/29928',
      },
      title: '2021 TOYOTA CAMRY SE',
      year: 2021,
      make: 'TOYOTA',
      model: 'CAMRY',
      trim: 'SE',
      body: ['sedan'],
      price_usd: 9900,
      mileage_mi: 41200,
      mileage_actual: true,
      engine_l: 2.5,
      turbo: false,
      power_hp: 203,
      fuel: 'gasoline',
      transmission: 'automatic',
      drive: 'fwd',
      run_drive: 'runs_drives',
      run_drive_text: 'заводится и передвигается. Ключ есть.',
      keys: true,
      airbags_deployed: false,
      damage: ['передняя часть', 'левая сторона'],
      title_type: 'SALVAGE',
      title_state: 'Texas',
      title_note: 'отметка BRANDED IF REBUILT',
      seller: 'страховая компания',
      state: 'Техас',
      state_code: 'TX',
      auction_date: '2026-12-03',
      vin_masked: '4T1G11AK0MU******',
      media: {
        video: { file: 'videos/29928.mp4', duration_s: 30.2, w: 1200, h: 1256, size_bytes: 3_456_789 },
        photos: [{ position: 0, src: 'photos/29928/01', w: 1080, h: 1130 }],
      },
      flags: [],
      raw_text: '2021 TOYOTA CAMRY SE\n…',
    };
    expect(CarSchema.parse(example)).toEqual(example);
  });

  it('rejects contract violations', () => {
    expect(CarSchema.safeParse(withPatch({ id: '29928' })).success).toBe(false);
    expect(CarSchema.safeParse(withPatch({ fuel: 'бензин' })).success).toBe(false);
    expect(CarSchema.safeParse(withPatch({ price_usd: 9900.5 })).success).toBe(false);
    expect(CarSchema.safeParse(withPatch({ auction_date: '3 декабря 2026' })).success).toBe(false);
    expect(CarSchema.safeParse(withPatch({ state_code: 'Texas' })).success).toBe(false);
    expect(
      CarSchema.safeParse(withPatch({ media: { video: null, photos: [{ position: 0, src: '../../etc/passwd', w: 1, h: 1 }] } }))
        .success,
    ).toBe(false);
    expect(
      CarSchema.safeParse(withPatch({ media: { video: { file: '/abs.mp4', duration_s: 1, w: 1, h: 1, size_bytes: 1 }, photos: [] } }))
        .success,
    ).toBe(false);
  });

  it('validateCars drops invalid and duplicate records, keeps the rest, sorts photos', () => {
    const shuffled = withPatch({
      id: 'fc-777',
      media: {
        video: null,
        photos: [
          { position: 1, src: 'photos/777/02', w: 1, h: 1 },
          { position: 0, src: 'photos/777/01', w: 1, h: 1 },
        ],
      },
    });
    const report = validateCars([sample, { id: 'fc-1', broken: true }, sample, shuffled]);
    expect(report.cars.map((c) => c.id)).toEqual([sample.id, 'fc-777']);
    expect(report.invalid).toHaveLength(1);
    expect(report.invalid[0]?.id).toBe('fc-1');
    expect(report.duplicates).toEqual([sample.id]);
    expect(report.cars[1]?.media.photos.map((p) => p.position)).toEqual([0, 1]);
  });

  it('validateCarsChunked gives the same report as validateCars across chunk borders', async () => {
    const raw = [sample, { id: 'fc-1', broken: true }, sample, withPatch({ id: 'fc-778' }), withPatch({ id: 'fc-779' })];
    expect(await validateCarsChunked(raw, 2)).toEqual(validateCars(raw));
  });

  it('envelope accepts any cars array; full file schema checks cars', () => {
    const file = {
      schema_version: 1,
      generated_at: '2026-12-02T01:00:00Z',
      source: { channel: 'demo', from_post: 1, to_post: 2 },
      cars: [{ nope: 1 }],
      skipped: [{ post_id: 5, reason: 'not a lot post' }],
    };
    expect(CarsEnvelopeSchema.safeParse(file).success).toBe(true);
    expect(CarsFileSchema.safeParse(file).success).toBe(false);
    expect(CarsEnvelopeSchema.safeParse({ ...file, schema_version: 2 }).success).toBe(false);
  });

  it('committed schema/cars.schema.json is up to date (run `npm run gen:schema`)', () => {
    expect(buildCarsJsonSchema()).toEqual(committedSchema);
  });
});
