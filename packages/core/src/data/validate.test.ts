import { z } from 'zod';
import * as zm from 'zod/mini';
import { describe, expect, it } from 'vitest';
import { validateItems, validateItemsChunked } from './validate';

const Classic = z.object({ id: z.string(), photos: z.array(z.object({ position: z.number() })) });
const Mini = zm.object({ id: zm.string(), rooms: zm.number() });

const sortPhotos = (item: z.infer<typeof Classic>) => ({
  ...item,
  photos: item.photos.slice().sort((a, b) => a.position - b.position),
});

describe('validateItems', () => {
  it('невалидные и дубли — в отчёт, остальные — в каталог (normalize применяется)', () => {
    const raw = [
      { id: 'a', photos: [{ position: 2 }, { position: 0 }] },
      { id: 'b', photos: 'nope' },
      { id: 'a', photos: [] },
      null,
    ];
    const report = validateItems(Classic, raw, { getId: (x) => x.id, normalize: sortPhotos });
    expect(report.items).toEqual([{ id: 'a', photos: [{ position: 0 }, { position: 2 }] }]);
    expect(report.duplicates).toEqual(['a']);
    expect(report.invalid.map((x) => [x.index, x.id])).toEqual([
      [1, 'b'],
      [3, undefined],
    ]);
    expect(report.invalid[0]?.error).toContain('photos');
  });

  it('схема zod/mini тоже подходит', () => {
    const report = validateItems(Mini, [{ id: 'x', rooms: 2 }, { id: 'y' }], { getId: (x) => x.id });
    expect(report.items).toEqual([{ id: 'x', rooms: 2 }]);
    expect(report.invalid).toHaveLength(1);
  });
});

describe('validateItemsChunked', () => {
  it('тот же отчёт, что и без порций (через границы порций)', async () => {
    const raw = Array.from({ length: 7 }, (_, i) => (i === 3 ? { id: 'bad' } : { id: `id${String(i % 5)}`, rooms: i }));
    const options = { getId: (x: { id: string }) => x.id };
    expect(await validateItemsChunked(Mini, raw, { ...options, chunk: 2 })).toEqual(validateItems(Mini, raw, options));
  });
});
