-- P3: viewing requests («Заявка на просмотр») from the Mini App.
-- Written ONLY by the Edge Function tbilisi-lead (secret key, after checking Telegram initData); the site roles
-- (anon, authenticated) have no access at all — the access test checks it. The function also reads this table to
-- limit how often one Telegram user can send requests. Rows hold contacts (phone / @username) → kept 90 days.
-- Rollback: select cron.unschedule('tbilisi-leads-cleanup'); drop table public.tbilisi_leads;

create table public.tbilisi_leads (
  id           bigint generated always as identity primary key,
  -- the listing may be deleted later; the request stays (who asked, when)
  listing_id   integer references public.listings (id) on delete set null,
  tg_user_id   bigint not null check (tg_user_id > 0),
  tg_username  text check (char_length(tg_username) between 1 and 32),
  tg_name      text check (char_length(tg_name) between 1 and 128),
  -- normalised by the function: +995555123456 or @username
  contact      text not null check (contact ~ '^(\+?[0-9]{7,15}|@[A-Za-z][A-Za-z0-9_]{3,31})$'),
  reply_via    text not null check (reply_via in ('telegram', 'whatsapp')),
  comment      text check (char_length(comment) <= 1000),
  move_in      date,
  lang         text not null check (lang in ('ru', 'en', 'ka')),
  created_at   timestamptz not null default now(),
  -- delivery to the realtor's chat: sent_at on success, send_error (Telegram's description) on failure
  sent_at      timestamptz,
  send_error   text check (char_length(send_error) <= 500),
  constraint tbilisi_leads_whatsapp_phone check (reply_via <> 'whatsapp' or contact ~ '^\+?[0-9]{7,15}$')
);

comment on table public.tbilisi_leads is
  'Viewing requests from the Mini App (P3). Written by Edge Function tbilisi-lead only; no site access; kept 90 days';

-- rate limit lookups: «requests of this user in the last N minutes» and «all requests today»
create index tbilisi_leads_user_recent on public.tbilisi_leads (tg_user_id, created_at desc);
create index tbilisi_leads_recent on public.tbilisi_leads (created_at desc);

alter table public.tbilisi_leads enable row level security;
-- no policies: under RLS that means «nothing» for the site roles; service_role bypasses RLS
revoke all on public.tbilisi_leads from anon, authenticated;
grant select, insert, update, delete on public.tbilisi_leads to service_role;

-- 01:40 in Tbilisi (UTC+4; cron runs in UTC). cron.schedule with an existing name replaces the job.
select cron.schedule(
  'tbilisi-leads-cleanup',
  '40 21 * * *',
  $$delete from public.tbilisi_leads where created_at < now() - interval '90 days'$$
);
