-- Tbilisi P2: the official NBG rate (GEL per 1 USD) is refreshed daily INSIDE the database.
--
-- pg_cron calls public.tbilisi_refresh_fx_rate(), which asks the NBG API synchronously (extension http) for the rate
-- in effect today (Tbilisi date) and upserts one fx_rates row. No key leaves Supabase: no GitHub secret, no Edge
-- Function. The site keeps reading fx_rates exactly as before (DATA-CONTRACT.md, section 4).
--
-- Shared sandbox (one project for several demo apps): the extensions are project-wide — `if not exists`, never drop
-- them with the app. Everything of the app carries the tbilisi prefix. To remove the app from the sandbox:
--   select cron.unschedule('tbilisi-fx-nbg'); drop function public.tbilisi_refresh_fx_rate(date);

create extension if not exists http with schema extensions;
create extension if not exists pg_cron with schema pg_catalog;
grant usage on schema cron to postgres;
grant all privileges on all tables in schema cron to postgres;

create or replace function public.tbilisi_refresh_fx_rate(p_date date default null)
returns numeric
language plpgsql
set search_path = ''
as $$
declare
  d     date := coalesce(p_date, (now() at time zone 'Asia/Tbilisi')::date);
  res   extensions.http_response;
  cur   jsonb;
  since date;
  rate  numeric;
  prev  numeric;
begin
  -- with &date= the API answers "the rate in effect on that day"; without it, in the evening it already gives
  -- tomorrow's rate (NBG publishes it the day before)
  perform extensions.http_set_curlopt('CURLOPT_TIMEOUT', '20');
  select * into res from extensions.http_get(
    'https://nbg.gov.ge/gw/api/ct/monetarypolicy/currencies/en/json/?currencies=USD&date=' || to_char(d, 'YYYY-MM-DD'));
  if res.status is distinct from 200 then
    raise exception 'NBG %: HTTP %', d, res.status;
  end if;

  select c into cur
  from jsonb_array_elements(res.content::jsonb -> 0 -> 'currencies') as c
  where c ->> 'code' = 'USD';
  if cur is null then
    raise exception 'NBG %: no USD in the answer', d;
  end if;

  since := left(cur ->> 'validFromDate', 10)::date;
  if since is null or since > d then
    raise exception 'NBG %: the rate is valid from %, not yet in effect', d, since;
  end if;
  rate := round((cur ->> 'rate')::numeric / (cur ->> 'quantity')::numeric, 4);
  if rate is null or rate <= 0 or rate >= 100 then
    raise exception 'NBG %: bad rate %', d, cur ->> 'rate';
  end if;

  -- a jump of more than 20% against the previous day is a broken answer, not a real move: keep the old rate
  select f.usd_gel into prev from public.fx_rates f where f.rate_date < d order by f.rate_date desc limit 1;
  if prev is not null and abs(rate / prev - 1) > 0.2 then
    raise exception 'NBG %: % vs % the day before — refused', d, rate, prev;
  end if;

  insert into public.fx_rates (rate_date, usd_gel, source, fetched_at)
  values (d, rate, 'nbg', now())
  on conflict (rate_date) do update
    set usd_gel = excluded.usd_gel, source = excluded.source, fetched_at = excluded.fetched_at;
  return rate;
end;
$$;

comment on function public.tbilisi_refresh_fx_rate(date) is
  'Fetches the NBG USD rate in effect on p_date (default: today in Tbilisi) and upserts fx_rates. Run by pg_cron job tbilisi-fx-nbg; not callable by the site roles';

-- server-only: Supabase grants EXECUTE on new public functions to the API roles by default — take it back
revoke execute on function public.tbilisi_refresh_fx_rate(date) from public, anon, authenticated;

comment on table public.fx_rates is
  'Official NBG rate in effect on rate_date (GEL per 1 USD). Filled daily by pg_cron job tbilisi-fx-nbg; the app uses the latest row';

-- 00:05 and 06:05 in Tbilisi (UTC+4; cron runs in UTC). The second run is a retry; both are idempotent upserts.
-- cron.schedule with an existing name replaces the job, so re-running this file is safe.
select cron.schedule('tbilisi-fx-nbg', '5 20,2 * * *', $$select public.tbilisi_refresh_fx_rate()$$);
