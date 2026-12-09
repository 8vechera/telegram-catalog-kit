-- P3, security review 09.12: the rate-limit check and the insert of a viewing request happen in ONE transaction,
-- under a lock. Before, tbilisi-lead counted rows over REST and then inserted: N parallel requests from one account
-- all saw the same counts and all got through. Now the function calls this one (rpc, secret key).
-- The limits live here, not in the caller: the database decides, the caller cannot pass its own numbers.
-- The site roles can neither call it nor touch the table or its id sequence — the access test checks it.
-- Rollback: drop function public.tbilisi_submit_lead(jsonb);

create or replace function public.tbilisi_submit_lead(lead jsonb)
returns bigint -- id of the new request; null when a limit is reached (nothing written)
language plpgsql
set search_path = ''
as $$
declare
  uid constant bigint := (lead ->> 'tg_user_id')::bigint;
  new_id bigint;
begin
  -- requests are rare: serialising all of them is simpler than anything cleverer; the lock ends with the transaction
  perform pg_advisory_xact_lock(hashtext('public.tbilisi_leads'));
  -- one person: at most 3 requests in 10 minutes and 10 a day; everybody together: at most 200 a day
  -- (keep in step with DATA-CONTRACT.md, section 9)
  if (select count(*) from public.tbilisi_leads
        where tg_user_id = uid and created_at >= now() - interval '10 minutes') >= 3
     or (select count(*) from public.tbilisi_leads
        where tg_user_id = uid and created_at >= now() - interval '1 day') >= 10
     or (select count(*) from public.tbilisi_leads
        where created_at >= now() - interval '1 day') >= 200
  then
    return null;
  end if;
  insert into public.tbilisi_leads (listing_id, tg_user_id, tg_username, tg_name, contact, reply_via, comment, move_in, lang)
  values (
    (lead ->> 'listing_id')::integer,
    uid,
    lead ->> 'tg_username',
    left(lead ->> 'tg_name', 128),
    lead ->> 'contact',
    lead ->> 'reply_via',
    lead ->> 'comment',
    (lead ->> 'move_in')::date,
    lead ->> 'lang'
  )
  returning id into new_id;
  return new_id;
end
$$;

comment on function public.tbilisi_submit_lead(jsonb) is
  'Viewing request from the Mini App: rate limits + insert under one lock. Called by Edge Function tbilisi-lead only';

-- Supabase grants EXECUTE on new public functions to anon/authenticated by default → take it back
revoke execute on function public.tbilisi_submit_lead(jsonb) from public, anon, authenticated;
grant execute on function public.tbilisi_submit_lead(jsonb) to service_role;

-- the identity sequence got the default grants too; PostgREST cannot reach it, but the site needs nothing here
revoke all on sequence public.tbilisi_leads_id_seq from anon, authenticated;
