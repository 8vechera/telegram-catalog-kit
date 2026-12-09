import { describe, expect, it } from 'vitest';
import {
  districtsPageUrl,
  fxRateUrl,
  LISTING_SELECT,
  listingsPageUrl,
  PHOTO_BUCKET,
  readSupabaseEnv,
  SUPABASE_ENV,
  SUPABASE_TABLES,
  supabasePhotoUrl,
} from './supabase-config';

const BASE = 'https://demo.supabase.co';
const KEY = 'sb_publishable_test';

/** Строка select из DATA-CONTRACT.md, раздел 1 — дословно. */
const CONTRACT_SELECT =
  'id,deal_type,price_usd,bedrooms,area_m2,floor,floors_total,district,address,lat,lng,location_precision,location_radius_m,renovation,new_building,pets_allowed,parking,min_term_months,commission_pct,description,listed_at,listing_photos(position,path,w,h)';

describe('Supabase: имена и адреса (DATA-CONTRACT.md)', () => {
  it('все имена — в одном модуле', () => {
    expect(SUPABASE_TABLES).toEqual({ listings: 'listings', districts: 'districts', fxRates: 'fx_rates' });
    expect(PHOTO_BUCKET).toBe('listing-photos');
    expect(SUPABASE_ENV).toEqual({ url: 'VITE_SUPABASE_URL', key: 'VITE_SUPABASE_PUBLISHABLE_KEY' });
    expect(LISTING_SELECT).toBe(CONTRACT_SELECT);
    expect(LISTING_SELECT).not.toContain('*');
  });

  it('объявления: select дословно, только опубликованные, новые сверху, фото по порядку, порции по 1000', () => {
    const url = new URL(listingsPageUrl(BASE, KEY, 1000));
    expect(url.origin + url.pathname).toBe(`${BASE}/rest/v1/listings`);
    expect(url.searchParams.get('select')).toBe(CONTRACT_SELECT);
    expect(url.searchParams.get('status')).toBe('eq.published');
    expect(url.searchParams.get('listing_photos.order')).toBe('position.asc');
    expect(url.searchParams.get('order')).toBe('listed_at.desc,id.desc');
    expect(url.searchParams.get('limit')).toBe('1000');
    expect(url.searchParams.get('offset')).toBe('1000');
    expect(url.searchParams.get('apikey')).toBe(KEY);
    // порядок параметров постоянный: preload из index.html совпадает с fetch символ в символ
    expect([...url.searchParams.keys()]).toEqual([
      'select',
      'status',
      'listing_photos.order',
      'order',
      'limit',
      'offset',
      'apikey',
    ]);
    expect(listingsPageUrl(BASE, KEY)).toBe(listingsPageUrl(BASE, KEY, 0));
  });

  it('районы и курс', () => {
    const d = new URL(districtsPageUrl(BASE, KEY));
    expect(d.pathname).toBe('/rest/v1/districts');
    expect(d.searchParams.get('select')).toBe('slug,parent_slug,name,lat,lng,sort_order');
    expect(d.searchParams.get('order')).toBe('sort_order.asc,slug.asc');
    const fx = new URL(fxRateUrl(BASE, KEY));
    expect(fx.pathname).toBe('/rest/v1/fx_rates');
    expect(fx.searchParams.get('select')).toBe('rate_date,usd_gel');
    expect(fx.searchParams.get('order')).toBe('rate_date.desc');
    expect(fx.searchParams.get('limit')).toBe('1');
  });

  it('фото из публичного бакета, части пути кодируются', () => {
    expect(supabasePhotoUrl(BASE, '123/01', 400)).toBe(`${BASE}/storage/v1/object/public/listing-photos/123/01-400.webp`);
    expect(supabasePhotoUrl(BASE, '123/01', 1080)).toBe(`${BASE}/storage/v1/object/public/listing-photos/123/01-1080.webp`);
  });

  it('адрес и ключ из окружения: обрезка «/», без значений — null', () => {
    expect(readSupabaseEnv({ VITE_SUPABASE_URL: `${BASE}/`, VITE_SUPABASE_PUBLISHABLE_KEY: KEY })).toEqual({
      url: BASE,
      key: KEY,
    });
    expect(readSupabaseEnv({ VITE_SUPABASE_URL: BASE })).toBeNull();
    expect(readSupabaseEnv({ VITE_SUPABASE_URL: ' ', VITE_SUPABASE_PUBLISHABLE_KEY: KEY })).toBeNull();
  });
});
