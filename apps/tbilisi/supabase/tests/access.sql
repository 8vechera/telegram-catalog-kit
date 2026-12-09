-- Access test (RLS + grants) on the REAL Supabase database. One transaction, ROLLBACK at the end: no test rows
-- stay behind. Run: tbilisi_import.py db-test. Any failure raises an exception (psql exits non-zero).
\set ON_ERROR_STOP on
begin;

-- every public table is under RLS
do $$
declare t text;
begin
  select string_agg(tablename, ', ') into t from pg_tables where schemaname = 'public' and not rowsecurity;
  if t is not null then raise exception 'FAIL: tables without RLS: %', t; end if;
  raise notice 'ok: RLS is on for every table in public';
end $$;

-- the site roles get SELECT policies only, and no table-level privilege except SELECT
do $$
declare r text; t text; p text;
begin
  if exists (select 1 from pg_policies where schemaname = 'public' and cmd <> 'SELECT'
             and roles && array['anon', 'authenticated', 'public']::name[]) then
    raise exception 'FAIL: a non-SELECT policy exists for the site roles';
  end if;
  foreach r in array array['anon', 'authenticated'] loop
    foreach t in array array['public.districts', 'public.listings', 'public.listing_photos', 'public.fx_rates'] loop
      foreach p in array array['INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER'] loop
        if has_table_privilege(r, t, p) then raise exception 'FAIL: % has % on %', r, p, t; end if;
      end loop;
    end loop;
    foreach p in array array['source_post_id', 'source_date', 'source_url', 'created_at', 'updated_at'] loop
      if has_column_privilege(r, 'public.listings', p, 'SELECT') then
        raise exception 'FAIL: % can read private column listings.%', r, p;
      end if;
    end loop;
    if has_function_privilege(r, 'public.i18n_ok(jsonb, text[])', 'EXECUTE') then
      raise exception 'FAIL: % can call i18n_ok', r;
    end if;
    -- P2: the daily NBG job — server-only (would make the database call the internet on demand)
    if has_function_privilege(r, 'public.tbilisi_refresh_fx_rate(date)', 'EXECUTE') then
      raise exception 'FAIL: % can call tbilisi_refresh_fx_rate', r;
    end if;
  end loop;
  raise notice 'ok: anon/authenticated — SELECT-only grants and policies; source_*/timestamps private';
end $$;

-- test data: a district, listings in every status, photos (ids from a range the channel never uses)
insert into public.districts (slug, name, lat, lng, sort_order)
values ('rlstest', '{"ru": "Тест", "en": "Test", "ka": "ტესტი"}', 41.7, 44.8, 9999);

insert into public.listings (id, status, price_usd, bedrooms, district, address, description, lat, lng,
                             location_precision, location_radius_m, source_post_id, source_url)
select v.id, v.status, 500, 1, 'rlstest',
       '{"ru": "ул. Тест 1", "en": "Test St 1", "ka": "ტესტის ქ. 1"}',
       '{"ru": "Тест", "en": "Test", "ka": "ტესტი"}',
       41.7, 44.8, 'approximate', 500, v.id, 'https://t.me/test/' || v.id
from (values (990000001, 'published'), (990000002, 'draft'), (990000003, 'rented'), (990000004, 'archived'))
  as v (id, status);

insert into public.listing_photos (listing_id, position, path, w, h)
values (990000001, 0, '990000001/01', 1080, 810),
       (990000002, 0, '990000002/01', 1080, 810),
       (990000003, 0, '990000003/01', 1080, 810);

-- the schema refuses incomplete or malformed rows (checked as the owner — the import writes this way)
do $$
begin
  begin
    insert into public.listings (id, status, price_usd, bedrooms, district, address, description, lat, lng,
                                 location_precision)
    values (990000005, 'published', 500, 1, 'rlstest', '{"ru": "ул. Тест 1"}', '{"ru": "Тест"}', 41.7, 44.8, 'exact');
    raise exception 'FAIL: published a listing without en/ka texts';
  exception when check_violation then null;
  end;
  begin
    insert into public.listings (id, district, address, lat, lng, location_precision)
    values (990000006, 'rlstest', '{"ru": "x", "de": "y"}', 41.7, 44.8, 'exact');
    raise exception 'FAIL: accepted an unknown language key';
  exception when check_violation then null;
  end;
  begin
    insert into public.listings (id, district, lat, lng, location_precision)
    values (990000007, 'rlstest', 41.7, 44.8, 'approximate');
    raise exception 'FAIL: approximate location without a radius';
  exception when check_violation then null;
  end;
  begin
    insert into public.listings (id, district, lat, lng, location_precision)
    values (990000008, 'rlstest', 44.8, 41.7, 'exact');
    raise exception 'FAIL: accepted swapped lat/lng';
  exception when check_violation then null;
  end;
  begin
    insert into public.listing_photos (listing_id, position, path, w, h) values (990000001, 1, '990000002/02', 1, 1);
    raise exception 'FAIL: photo path of another listing';
  exception when check_violation then null;
  end;
  raise notice 'ok: constraints — published needs ru/en/ka, known languages only, radius, lat/lng range, photo path';
end $$;

-- what a site visitor can and cannot do: checked as both frontend roles
do $outer$
declare r text;
begin
  foreach r in array array['anon', 'authenticated'] loop
    execute format('set local role %I', r);

    if (select count(*) from public.listings where id between 990000001 and 990000009) <> 1 then
      raise exception 'FAIL (%): sees listings that are not published', r;
    end if;
    if (select count(*) from public.listing_photos where listing_id between 990000001 and 990000009) <> 1 then
      raise exception 'FAIL (%): sees photos of unpublished listings', r;
    end if;
    if not exists (select 1 from public.districts where slug = 'rlstest') then
      raise exception 'FAIL (%): cannot read districts', r;
    end if;
    if not exists (select 1 from public.fx_rates) then
      raise exception 'FAIL (%): cannot read fx_rates (or the seed row is missing)', r;
    end if;
    -- the exact columns of the frontend select are readable
    perform id, deal_type, price_usd, bedrooms, area_m2, floor, floors_total, district, address, lat, lng,
            location_precision, location_radius_m, renovation, new_building, pets_allowed, parking, min_term_months,
            commission_pct, description, listed_at
    from public.listings where status = 'published' and id = 990000001;

    begin
      perform source_url from public.listings where id = 990000001;
      raise exception 'FAIL (%): read listings.source_url', r;
    exception when insufficient_privilege then null;
    end;
    begin
      perform * from public.listings where id = 990000001;
      raise exception 'FAIL (%): select * on listings works (private columns exposed)', r;
    exception when insufficient_privilege then null;
    end;
    begin
      insert into public.listings (id, district, lat, lng, location_precision)
      values (990000009, 'rlstest', 41.7, 44.8, 'exact');
      raise exception 'FAIL (%): inserted a listing', r;
    exception when insufficient_privilege then null;
    end;
    begin
      update public.listings set price_usd = 1 where id = 990000001;
      raise exception 'FAIL (%): updated a listing', r;
    exception when insufficient_privilege then null;
    end;
    begin
      delete from public.listings where id = 990000001;
      raise exception 'FAIL (%): deleted a listing', r;
    exception when insufficient_privilege then null;
    end;
    begin
      insert into public.listing_photos (listing_id, position, path, w, h) values (990000001, 5, '990000001/06', 1, 1);
      raise exception 'FAIL (%): inserted a photo', r;
    exception when insufficient_privilege then null;
    end;
    begin
      update public.districts set sort_order = 1 where slug = 'rlstest';
      raise exception 'FAIL (%): updated a district', r;
    exception when insufficient_privilege then null;
    end;
    begin
      insert into public.fx_rates (rate_date, usd_gel) values ('1999-01-01', 1);
      raise exception 'FAIL (%): inserted an fx rate', r;
    exception when insufficient_privilege then null;
    end;
    begin
      truncate public.fx_rates;
      raise exception 'FAIL (%): truncated fx_rates', r;
    exception when insufficient_privilege then null;
    end;
    -- P3: viewing requests hold contacts → the site can neither read nor write them (only the Edge Function can)
    begin
      perform 1 from public.tbilisi_leads limit 1;
      raise exception 'FAIL (%): read tbilisi_leads', r;
    exception when insufficient_privilege then null;
    end;
    begin
      insert into public.tbilisi_leads (tg_user_id, contact, reply_via, lang) values (1, '@rlstest', 'telegram', 'en');
      raise exception 'FAIL (%): inserted a viewing request', r;
    exception when insufficient_privilege then null;
    end;
    begin
      insert into storage.objects (bucket_id, name) values ('listing-photos', '990000001/99-400.webp');
      raise exception 'FAIL (%): wrote a file into the bucket', r;
    exception when insufficient_privilege then null;
    end;
    begin
      if (select count(*) from storage.objects where bucket_id = 'listing-photos') <> 0 then
        raise exception 'FAIL (%): can list files of the bucket', r;
      end if;
    exception when insufficient_privilege then null;
    end;

    execute 'reset role';
    raise notice 'ok: % — reads published listings (public columns), their photos, districts, fx; no writes, no file list', r;
  end loop;
end $outer$;

-- the NBG rate is refreshed daily by pg_cron (migration 20261208180000_fx_daily.sql)
do $$
declare last date;
begin
  if not exists (select 1 from cron.job
                 where jobname = 'tbilisi-fx-nbg' and active
                   and command = 'select public.tbilisi_refresh_fx_rate()') then
    raise exception 'FAIL: cron job tbilisi-fx-nbg is missing or inactive';
  end if;
  select max(rate_date) into last from public.fx_rates;
  -- not a failure (NBG may be down for a day), but worth seeing
  if last < (now() at time zone 'Asia/Tbilisi')::date - 3 then
    raise warning 'fx_rates: the latest rate is from % — check cron.job_run_details', last;
  end if;
  raise notice 'ok: cron job tbilisi-fx-nbg is scheduled; latest rate %', last;
end $$;

-- P3: viewing requests — no table privilege for the site roles; the schema refuses bad rows; 90-day cleanup job
do $$
declare r text; p text;
begin
  foreach r in array array['anon', 'authenticated'] loop
    foreach p in array array['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER'] loop
      if has_table_privilege(r, 'public.tbilisi_leads', p) then
        raise exception 'FAIL: % has % on tbilisi_leads', r, p;
      end if;
    end loop;
    foreach p in array array['USAGE', 'SELECT', 'UPDATE'] loop
      if has_sequence_privilege(r, 'public.tbilisi_leads_id_seq', p) then
        raise exception 'FAIL: % has % on tbilisi_leads_id_seq', r, p;
      end if;
    end loop;
    if has_function_privilege(r, 'public.tbilisi_submit_lead(jsonb)', 'EXECUTE') then
      raise exception 'FAIL: % can call tbilisi_submit_lead', r;
    end if;
  end loop;
  if not has_function_privilege('service_role', 'public.tbilisi_submit_lead(jsonb)', 'EXECUTE') then
    raise exception 'FAIL: service_role (the Edge Function) cannot call tbilisi_submit_lead';
  end if;
  insert into public.tbilisi_leads (listing_id, tg_user_id, contact, reply_via, lang)
  values (990000001, 1, '+995555123456', 'whatsapp', 'ru'), (990000001, 1, '@rls_test', 'telegram', 'ka');
  begin
    insert into public.tbilisi_leads (tg_user_id, contact, reply_via, lang) values (1, '@rls_test', 'whatsapp', 'ru');
    raise exception 'FAIL: WhatsApp request without a phone number';
  exception when check_violation then null;
  end;
  begin
    insert into public.tbilisi_leads (tg_user_id, contact, reply_via, lang) values (1, 'call me <b>', 'telegram', 'ru');
    raise exception 'FAIL: accepted a contact that is neither a phone nor an @username';
  exception when check_violation then null;
  end;
  if not exists (select 1 from cron.job where jobname = 'tbilisi-leads-cleanup' and active
                   and command like 'delete from public.tbilisi_leads where created_at < now() - interval%') then
    raise exception 'FAIL: cron job tbilisi-leads-cleanup is missing or inactive';
  end if;
  raise notice 'ok: tbilisi_leads — no site access, phone for WhatsApp, contact format, 90-day cleanup';
end $$;

-- P3 (review 09.12): limits are checked and the row written by one function under a lock — the 4th request of
-- one person within 10 minutes gets null and writes nothing; another person still gets through
do $$
declare
  ids bigint[] := '{}';
  lead jsonb := jsonb_build_object('listing_id', 990000001, 'tg_user_id', 990000001, 'tg_name', 'RLS test',
                                   'contact', '@rls_test', 'reply_via', 'telegram', 'lang', 'en');
begin
  for i in 1..4 loop
    ids := ids || public.tbilisi_submit_lead(lead);
  end loop;
  if ids[1] is null or ids[2] is null or ids[3] is null then
    raise exception 'FAIL: tbilisi_submit_lead refused one of the first 3 requests: %', ids;
  end if;
  if ids[4] is not null then
    raise exception 'FAIL: tbilisi_submit_lead let the 4th request in 10 minutes through';
  end if;
  if (select count(*) from public.tbilisi_leads where tg_user_id = 990000001) <> 3 then
    raise exception 'FAIL: a refused request still wrote a row';
  end if;
  if public.tbilisi_submit_lead(lead || '{"tg_user_id": 990000002}') is null then
    raise exception 'FAIL: the limit of one person blocked another';
  end if;
  raise notice 'ok: tbilisi_submit_lead — 3 per 10 minutes per person, refused requests write nothing';
end $$;

-- the bucket is public for direct URLs only and accepts only webp
do $$
begin
  if not exists (select 1 from storage.buckets
                 where id = 'listing-photos' and public and allowed_mime_types = array['image/webp']) then
    raise exception 'FAIL: bucket listing-photos is not configured';
  end if;
  raise notice 'ok: bucket listing-photos — public, image/webp only';
end $$;

rollback;
