-- Tbilisi P1: reference data — districts and the first NBG rate. Re-running is safe (upserts).
--
-- Districts: the 10 administrative districts + the neighbourhoods the channel tags (parent_slug). The same list
-- lives in apps/tbilisi/tools/tbimport/districts.py (hashtag aliases, fallback radius); a pytest keeps the two
-- in sync. Centres are approximate (±1 km): map "fly to" and the centre of approximate-location circles.

insert into public.districts (slug, parent_slug, name, lat, lng, sort_order) values
  ('mtatsminda',     null,          '{"ru": "Мтацминда", "en": "Mtatsminda", "ka": "მთაწმინდა"}',             41.6950, 44.7930, 10),
  ('vake',           null,          '{"ru": "Ваке", "en": "Vake", "ka": "ვაკე"}',                              41.7085, 44.7590, 20),
  ('saburtalo',      null,          '{"ru": "Сабуртало", "en": "Saburtalo", "ka": "საბურთალო"}',              41.7280, 44.7560, 30),
  ('vazha-pshavela', 'saburtalo',   '{"ru": "Важа-Пшавела", "en": "Vazha-Pshavela", "ka": "ვაჟა-ფშაველა"}',   41.7230, 44.7410, 31),
  ('chughureti',     null,          '{"ru": "Чугурети", "en": "Chughureti", "ka": "ჩუღურეთი"}',               41.7120, 44.8020, 40),
  ('krtsanisi',      null,          '{"ru": "Крцаниси", "en": "Krtsanisi", "ka": "კრწანისი"}',                41.6760, 44.8200, 50),
  ('isani',          null,          '{"ru": "Исани", "en": "Isani", "ka": "ისანი"}',                           41.6900, 44.8350, 60),
  ('samgori',        null,          '{"ru": "Самгори", "en": "Samgori", "ka": "სამგორი"}',                     41.6970, 44.8700, 70),
  ('didube',         null,          '{"ru": "Дидубе", "en": "Didube", "ka": "დიდუბე"}',                        41.7500, 44.7800, 80),
  ('nadzaladevi',    null,          '{"ru": "Надзаладеви", "en": "Nadzaladevi", "ka": "ნაძალადევი"}',          41.7480, 44.7950, 90),
  ('sanzona',        'nadzaladevi', '{"ru": "Санзона", "en": "Sanzona", "ka": "სანზონა"}',                     41.7700, 44.7780, 91),
  ('gldani',         null,          '{"ru": "Глдани", "en": "Gldani", "ka": "გლდანი"}',                        41.7920, 44.8180, 100)
on conflict (slug) do update
  set parent_slug = excluded.parent_slug,
      name = excluded.name,
      lat = excluded.lat,
      lng = excluded.lng,
      sort_order = excluded.sort_order;

-- First fx row, so the app shows GEL before the daily job (P2) exists. NBG API
-- https://nbg.gov.ge/gw/api/ct/monetarypolicy/currencies/en/json/?currencies=USD&date=2026-12-07
-- → 2.5902 GEL per 1 USD (set 04.12, validFromDate 05.12, in effect on 07.12; fetched 07.12 ~20:25 +04).
-- The 08.12 rate (2.5898) was already published that evening — not stored: rows are "rate in effect on rate_date".
insert into public.fx_rates (rate_date, usd_gel, source, fetched_at)
values ('2026-12-07', 2.5902, 'nbg', '2026-12-07 20:25:00+04')
on conflict (rate_date) do nothing;
