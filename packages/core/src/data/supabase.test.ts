import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchAllPages, POSTGREST_PAGE, postgrestPageUrl, publicPhotoUrl, type PostgrestPageQuery } from './supabase';

const QUERY: PostgrestPageQuery = {
  from: 'listings',
  select: 'id,title,listing_photos(position,path)',
  filters: { status: 'eq.published', deal: 'eq.rent' },
  order: 'published_at.desc',
};

describe('postgrestPageUrl', () => {
  it('параметры в постоянном порядке: select, фильтры, order, limit, offset, apikey', () => {
    const url = postgrestPageUrl('https://x.supabase.co', 'sb_publishable_K', QUERY, 2000);
    expect(url.startsWith('https://x.supabase.co/rest/v1/listings?')).toBe(true);
    expect([...new URL(url).searchParams.keys()]).toEqual([
      'select',
      'status',
      'deal',
      'order',
      'limit',
      'offset',
      'apikey',
    ]);
    const q = new URL(url).searchParams;
    expect(q.get('select')).toBe('id,title,listing_photos(position,path)');
    expect(q.get('limit')).toBe(String(POSTGREST_PAGE));
    expect(q.get('offset')).toBe('2000');
    expect(q.get('apikey')).toBe('sb_publishable_K');
  });

  it('по умолчанию — первая порция; свой размер порции', () => {
    const q = new URL(postgrestPageUrl('https://x.supabase.co', 'k', { ...QUERY, limit: 50 })).searchParams;
    expect(q.get('offset')).toBe('0');
    expect(q.get('limit')).toBe('50');
  });
});

describe('fetchAllPages', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('порции подряд, пока очередная не короче размера; голый fetch(url) без опций', async () => {
    const calls: unknown[][] = [];
    const sizes = [3, 3, 1];
    vi.stubGlobal('fetch', (...args: unknown[]) => {
      calls.push(args);
      const n = sizes[calls.length - 1] ?? 0;
      return Promise.resolve(Response.json(Array.from({ length: n }, (_, i) => ({ i }))));
    });
    const rows = await fetchAllPages((offset) => `https://x/p?offset=${String(offset)}`, 3);
    expect(rows).toHaveLength(7);
    expect(calls).toEqual([['https://x/p?offset=0'], ['https://x/p?offset=3'], ['https://x/p?offset=6']]);
  });

  it('ровно полная последняя порция — ещё один запрос, пустой ответ завершает', async () => {
    let n = 0;
    vi.stubGlobal('fetch', () => Promise.resolve(Response.json(n++ === 0 ? [{}, {}] : [])));
    expect(await fetchAllPages(() => 'https://x/p', 2)).toHaveLength(2);
    expect(n).toBe(2);
  });

  it('ошибка HTTP — исключение с кодом', async () => {
    vi.stubGlobal('fetch', () => Promise.resolve(new Response('nope', { status: 503 })));
    await expect(fetchAllPages(() => 'https://x/p')).rejects.toThrow('Supabase: HTTP 503');
  });
});

describe('publicPhotoUrl', () => {
  it('публичный бакет, размер в имени файла, части пути кодируются', () => {
    expect(publicPhotoUrl('https://x.supabase.co', 'car-photos', '29167/01', 400)).toBe(
      'https://x.supabase.co/storage/v1/object/public/car-photos/29167/01-400.webp',
    );
    expect(publicPhotoUrl('https://x.supabase.co', 'flat-photos', 'Ваке 12/фото 1', 1080)).toBe(
      'https://x.supabase.co/storage/v1/object/public/flat-photos/%D0%92%D0%B0%D0%BA%D0%B5%2012/%D1%84%D0%BE%D1%82%D0%BE%201-1080.webp',
    );
  });
});
