-- FoxCars P2: лоты, фото, доступ. Контракт полей — apps/foxcars/DATA-CONTRACT.md (cars.json → строки).
--
-- Кто что может:
--   anon / authenticated (ключ sb_publishable_ во фронте) — ТОЛЬКО читать опубликованные лоты и их фото;
--   service_role (ключ sb_secret_ у импорта на ПК разработчика) — пишет; RLS он обходит по определению.
-- Фото — в публичном бакете car-photos (<post_id>/<NN>-400.webp и -1080.webp); список файлов аноним не видит.

-- ── лоты ───────────────────────────────────────────────────────────────────────────────────────────────
create table public.cars (
  id                text primary key check (id ~ '^fc-[0-9]+$'),
  status            text not null default 'published' check (status in ('draft', 'published', 'archived')),
  source_post_id    integer not null unique check (source_post_id > 0),
  source_date       timestamptz not null,
  source_edit_date  timestamptz,
  source_url        text not null check (source_url ~ '^https://t\.me/'),
  title             text not null check (title <> ''),
  year              smallint not null check (year between 1900 and 2100),
  make              text not null check (make <> ''),
  model             text not null check (model <> ''),
  trim              text,
  body              text[] not null default '{}' check (body <@ array[
                      'sedan', 'hatchback', 'wagon', 'crossover', 'offroad', 'coupe', 'convertible', 'pickup',
                      'minivan', 'van', 'other']::text[]),
  price_usd         integer check (price_usd >= 0),
  mileage_mi        integer check (mileage_mi >= 0),
  mileage_actual    boolean,
  engine_l          numeric(3, 1) check (engine_l > 0),
  turbo             boolean,
  power_hp          integer check (power_hp > 0),
  fuel              text check (fuel in ('gasoline', 'diesel', 'hybrid', 'plugin_hybrid', 'electric', 'flex', 'other')),
  transmission      text check (transmission in ('automatic', 'manual', 'cvt', 'other')),
  drive             text check (drive in ('awd', '4wd', 'fwd', 'rwd')),
  run_drive         text check (run_drive in ('runs_drives', 'starts', 'no_start', 'unknown')),
  run_drive_text    text,
  keys              boolean,
  airbags_deployed  boolean,
  damage            text[] not null default '{}',
  title_type        text,
  title_state       text,
  title_note        text,
  seller            text,
  state             text,
  state_code        text check (state_code ~ '^[A-Z]{2}$'),
  auction_date      date,
  vin_masked        text,
  flags             text[] not null default '{}',
  raw_text          text not null default '',
  imported_at       timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

comment on table public.cars is 'Лоты FoxCars (один пост @FoxCars_katalog = один лот). Пишет только импорт (service_role).';
comment on column public.cars.body is 'Типы кузова по VIN (NHTSA vPIC), не из поста; Grand Cherokee — crossover и offroad';
comment on column public.cars.status is 'published — видно всем; draft/archived — только service_role';

-- выборка каталога (опубликованные, свежие сверху) и чистка прошедших аукционов
create index cars_published_idx on public.cars (source_post_id desc) where status = 'published';
create index cars_auction_date_idx on public.cars (auction_date);

-- ── фото ───────────────────────────────────────────────────────────────────────────────────────────────
create table public.car_photos (
  car_id    text not null references public.cars (id) on delete cascade,
  position  smallint not null check (position >= 0),
  path      text not null check (path ~ '^[0-9]+/[0-9]{2}$'),
  w         smallint not null check (w > 0),
  h         smallint not null check (h > 0),
  primary key (car_id, position)
);

comment on table public.car_photos is 'Кадры лота: файлы car-photos/<path>-400.webp и <path>-1080.webp; position 0 — обложка';

-- ── updated_at ─────────────────────────────────────────────────────────────────────────────────────────
-- Общая с другими приложениями песочницы (все демо — в одном проекте Supabase, схема public): у всех ОДИНАКОВОЕ
-- тело, поэтому «or replace» — приложения ставятся в любом порядке. При выезде приложения не удалять.
create or replace function public.touch_updated_at() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger cars_touch_updated_at before update on public.cars
  for each row execute function public.touch_updated_at();

-- ── доступ ─────────────────────────────────────────────────────────────────────────────────────────────
alter table public.cars enable row level security;
alter table public.car_photos enable row level security;

-- по умолчанию Supabase раздаёт anon/authenticated все права на новые таблицы — оставляем только чтение
revoke all on public.cars, public.car_photos from anon, authenticated;
grant select on public.cars, public.car_photos to anon, authenticated;
revoke all on function public.touch_updated_at() from public, anon, authenticated;

create policy cars_read_published on public.cars
  for select to anon, authenticated
  using (status = 'published');

create policy car_photos_read_published on public.car_photos
  for select to anon, authenticated
  using (exists (select 1 from public.cars c where c.id = car_id and c.status = 'published'));

-- ── бакет фото ─────────────────────────────────────────────────────────────────────────────────────────
-- public = файлы отдаются по прямой ссылке без ключа; политик на storage.objects нет → аноним не может
-- ни перечислить, ни записать файлы (пишет только service_role)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('car-photos', 'car-photos', true, 1048576, array['image/webp'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;
