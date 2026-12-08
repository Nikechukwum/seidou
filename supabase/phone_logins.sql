-- ============================================================================
-- PHONE LOGINS — which account a phone number signs in to.
-- Run once in the Supabase SQL editor.
-- ----------------------------------------------------------------------------
-- Phone accounts are email + password accounts whose login email is made from
-- the number (2348031234567@phone.seidou.vercel.app, see lib/authIdentifier.ts).
-- When the user links and confirms a real email, Supabase replaces that login
-- email, so the number alone no longer says which account it is. This table
-- remembers it, so the phone number keeps working for Log In and Forgot
-- Password (app/api/auth/phone/route.ts).
--
-- It is filled by a trigger when the account is created, from the made-up
-- login email, so a number belongs to the account that signed up with it.
-- Changing the phone on the profile does not change it.
--
-- Only the server reads it (direct database connection). RLS is on with no
-- policies, so the browser can never see which account a number belongs to.
-- ============================================================================

create table if not exists public.phone_logins (
  phone      text        primary key,           -- +2348031234567
  user_id    uuid        not null unique references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

alter table public.phone_logins enable row level security;

create or replace function public.record_phone_login()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.email like '%@phone.seidou.vercel.app' then
    insert into public.phone_logins (phone, user_id)
    values ('+' || split_part(new.email, '@', 1), new.id)
    on conflict do nothing;
  end if;
  return new;
end;
$$;

revoke all on function public.record_phone_login() from public;

drop trigger if exists on_auth_user_created_phone_login on auth.users;
create trigger on_auth_user_created_phone_login
  after insert on auth.users
  for each row execute function public.record_phone_login();

-- Phone accounts created before this file was run.
insert into public.phone_logins (phone, user_id)
select '+' || split_part(email, '@', 1), id
  from auth.users
 where email like '%@phone.seidou.vercel.app'
on conflict do nothing;
