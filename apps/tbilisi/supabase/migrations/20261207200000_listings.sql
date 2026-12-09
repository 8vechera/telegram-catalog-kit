-- Tbilisi P1: districts, listings, photos, fx rates, access. Row shapes the frontend reads —
-- apps/tbilisi/DATA-CONTRACT.md; loader — apps/tbilisi/tools (tbilisi_import.py push).
--
-- Who can do what:
--   anon / authenticated (sb_publishable_ key in the frontend) — SELECT only: published listings (and only their
--     public columns — source_* and timestamps stay private), their photos, districts, fx rates. No writes.
--   service_role (sb_secret_ key: Storage uploads from the developer's PC) and postgres (psql via the Session pooler: rows) —
--     write; both bypass RLS. Grants are explicit: Supabase is moving new projects to opt-in grants.
-- Photos — public bucket listing-photos (<listing id>/<NN>-400.webp and -1080.webp); no policies on
-- storage.objects → anon cannot list or write files, only fetch them by their public URL.
--
-- i18n: one jsonb object per translatable field — {"ru": …, "en": …, "ka": …}. The app loads the whole catalogue
-- once and switches language instantly in the browser, so all languages travel together anyway; an object maps
-- 1:1 to Record<'ru'|'en'|'ka', string> in the shared core, has the same shape everywhere (district names,
-- addresses, descriptions) and a 4th language needs no table rewrite. public.i18n_ok() keeps the DB strict:
-- only ru/en/ka keys, non-empty strings, required keys present; published rows must have all three.

-- ── helpers ────────────────────────────────────────────────────────────────────────────────────────────
create function public.i18n_ok(v jsonb, required text[]) returns boolean
language sql
immutable
parallel safe
set search_path = ''
as $$
  select case
    when v is null or jsonb_typeof(v) <> 'object' then false
    when not (v ?& required) then false
    else not exists (
      select 1
      from jsonb_each(v) as e (key, value)
      where e.key <> all (array['ru', 'en', 'ka'])
         or jsonb_typeof(e.value) <> 'string'
         or btrim(e.value #>> '{}') = ''
         or length(e.value #>> '{}') > 4000
    )
  end;
$$;

comment on function public.i18n_ok(jsonb, text[]) is
  'i18n text object: keys only ru/en/ka, values non-empty strings (<= 4000 chars), all of `required` present';

-- Shared with the other apps of the sandbox project (all demos live in one Supabase project, public schema):
-- every app defines it with the SAME body, hence "or replace" — apps install in any order. Never drop it with an app.
create or replace function public.touch_updated_at() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ── districts ──────────────────────────────────────────────────────────────────────────────────────────
create table public.districts (
  slug         text primary key check (slug ~ '^[a-z]+(-[a-z]+)*$'),
  parent_slug  text references public.districts (slug) on update cascade,
  name         jsonb not null check (public.i18n_ok(name, '{ru,en,ka}')),
  lat          double precision not null check (lat between 41.0 and 43.6),
  lng          double precision not null check (lng between 39.9 and 46.8),
  sort_order   smallint not null,
  constraint districts_not_own_parent check (parent_slug is distinct from slug)
);

comment on table public.districts is
  'Tbilisi districts and the neighbourhoods the channel tags (parent_slug = administrative district). Reference data';
comment on column public.districts.lat is 'Approximate centre (WGS84): map "fly to" and fallback for approximate locations';

-- ── listings ───────────────────────────────────────────────────────────────────────────────────────────
create table public.listings (
  id                  integer primary key check (id > 0),
  status              text not null default 'draft'
                        check (status in ('draft', 'published', 'rented', 'archived')),
  deal_type           text not null default 'long_term_rent'
                        check (deal_type in ('long_term_rent', 'daily_rent', 'sale')),
  price_usd           integer check (price_usd > 0),
  bedrooms            smallint check (bedrooms between 0 and 20),
  area_m2             numeric(6, 1) check (area_m2 > 0),
  floor               smallint check (floor between -3 and 100),
  floors_total        smallint check (floors_total between 1 and 100),
  district            text not null references public.districts (slug) on update cascade,
  address             jsonb check (address is null or public.i18n_ok(address, '{}')),
  lat                 double precision not null check (lat between 41.0 and 43.6),
  lng                 double precision not null check (lng between 39.9 and 46.8),
  location_precision  text not null check (location_precision in ('exact', 'approximate')),
  location_radius_m   integer,
  renovation          text check (renovation in
                        ('new', 'old', 'needs_repair', 'white_frame', 'black_frame', 'green_frame')),
  new_building        boolean,
  pets_allowed        boolean,
  parking             boolean,
  min_term_months     smallint check (min_term_months between 1 and 120),
  commission_pct      numeric(4, 1) check (commission_pct between 0 and 100),
  description         jsonb check (description is null or public.i18n_ok(description, '{}')),
  listed_at           timestamptz not null default now(),
  source_post_id      integer unique check (source_post_id > 0),
  source_date         timestamptz,
  source_url          text check (source_url ~ '^https://t\.me/[A-Za-z0-9_]+/[0-9]+$'),
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  constraint listings_floor_within_building
    check (floor is null or floors_total is null or floor <= floors_total),
  constraint listings_location_radius check (   -- "is not null": a NULL comparison would let the row through
    (location_precision = 'exact' and location_radius_m is null)
    or (location_precision = 'approximate' and location_radius_m is not null
        and location_radius_m between 50 and 5000)),
  constraint listings_published_complete check (
    status <> 'published' or (
      price_usd is not null
      and bedrooms is not null
      and public.i18n_ok(address, '{ru,en,ka}')
      and public.i18n_ok(description, '{ru,en,ka}')))
);

comment on table public.listings is
  'Listings (one channel post = one listing). Written only by the import (postgres) / later the admin';
comment on column public.listings.id is 'Public object number (the channel''s object hashtag, e.g. #Объект123 → 123)';
comment on column public.listings.status is 'published — visible to everyone; draft/rented/archived — owner only';
comment on column public.listings.price_usd is
  'USD: per month (long_term_rent), per night (daily_rent), total (sale). GEL is computed with the latest fx_rates row';
comment on column public.listings.bedrooms is 'Bedrooms (the local market counts bedrooms, not rooms); 0 = studio';
comment on column public.listings.location_radius_m is
  'Approximate locations only: radius of the circle the map draws around lat/lng';
comment on column public.listings.listed_at is 'When the listing appeared (post date for imported rows); catalogue order';
comment on column public.listings.source_url is 'Private (no anon grant): spec work — the realtor''s channel is not revealed';

-- catalogue: all published, newest first (order=listed_at.desc,id.desc)
create index listings_published_idx on public.listings (listed_at desc, id desc) where status = 'published';
-- FK side of districts (district rename / delete checks)
create index listings_district_idx on public.listings (district);

create trigger listings_touch_updated_at before update on public.listings
  for each row execute function public.touch_updated_at();

-- ── photos ─────────────────────────────────────────────────────────────────────────────────────────────
create table public.listing_photos (
  listing_id  integer not null references public.listings (id) on delete cascade,
  position    smallint not null check (position between 0 and 99),
  path        text not null unique check (path ~ '^[0-9]+/[0-9]{2}$'),
  w           smallint not null check (w > 0),
  h           smallint not null check (h > 0),
  primary key (listing_id, position),
  constraint listing_photos_path_in_listing check (split_part(path, '/', 1) = listing_id::text)
);

comment on table public.listing_photos is
  'Photos: files listing-photos/<path>-400.webp and <path>-1080.webp; w/h = size of the -1080 file; position 0 = cover';

-- ── fx rates ───────────────────────────────────────────────────────────────────────────────────────────
create table public.fx_rates (
  rate_date   date primary key,
  usd_gel     numeric(8, 4) not null check (usd_gel > 0 and usd_gel < 100),
  source      text not null default 'nbg' check (source in ('nbg')),
  fetched_at  timestamptz not null default now()
);

comment on table public.fx_rates is
  'Official NBG rate in effect on rate_date (GEL per 1 USD). Filled daily (P2); the app uses the latest row';

-- ── access ─────────────────────────────────────────────────────────────────────────────────────────────
alter table public.districts enable row level security;
alter table public.listings enable row level security;
alter table public.listing_photos enable row level security;
alter table public.fx_rates enable row level security;

-- start from nothing, then grant exactly what the site needs
revoke all on public.districts, public.listings, public.listing_photos, public.fx_rates from anon, authenticated;
grant select on public.districts, public.listing_photos, public.fx_rates to anon, authenticated;
-- listings: column list = the frontend select (DATA-CONTRACT.md) + status (filter); test: access.sql
grant select (
  id, status, deal_type, price_usd, bedrooms, area_m2, floor, floors_total, district, address, lat, lng,
  location_precision, location_radius_m, renovation, new_building, pets_allowed, parking, min_term_months,
  commission_pct, description, listed_at
) on public.listings to anon, authenticated;

grant select, insert, update, delete on public.districts, public.listings, public.listing_photos, public.fx_rates
  to service_role;

revoke all on function public.touch_updated_at() from public, anon, authenticated;
revoke all on function public.i18n_ok(jsonb, text[]) from public, anon, authenticated;
-- CHECK constraints call i18n_ok with the writer's rights
grant execute on function public.i18n_ok(jsonb, text[]) to service_role;

create policy districts_read on public.districts
  for select to anon, authenticated
  using (true);

create policy fx_rates_read on public.fx_rates
  for select to anon, authenticated
  using (true);

create policy listings_read_published on public.listings
  for select to anon, authenticated
  using (status = 'published');

create policy listing_photos_read_published on public.listing_photos
  for select to anon, authenticated
  using (exists (select 1 from public.listings l where l.id = listing_id and l.status = 'published'));

-- ── photo bucket ───────────────────────────────────────────────────────────────────────────────────────
-- public = files are served by direct URL without a key; no policies on storage.objects → anon can neither
-- list nor write (uploads: sb_secret_ key only)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('listing-photos', 'listing-photos', true, 1048576, array['image/webp'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;
