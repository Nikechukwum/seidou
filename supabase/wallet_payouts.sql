-- ============================================================================
-- WALLET PAYOUTS — bank withdrawals and airtime deposits.
-- Run once in the Supabase SQL editor.
-- ----------------------------------------------------------------------------
-- withdrawals      one row per withdrawal. The amount is taken off
--                  users.cash_balance when the row is created, then sent to
--                  the bank with a Paystack transfer. If the transfer fails or
--                  is reversed, the amount is put back and the row is marked
--                  'failed' / 'reversed' (refunded_at is set, so it can only
--                  be refunded once).
--
-- airtime_deposits one row per "Fund with Airtime" deposit. It stays 'pending'
--                  until the team confirms the airtime on VTUAfrica and credits
--                  the wallet, then marks it 'credited' (or 'failed').
--
-- Only the server reads and writes these (direct database connection, see
-- app/api/wallet/*). RLS is on with no policies, so the browser cannot touch
-- them, not even its own rows.
-- ============================================================================

create table if not exists public.withdrawals (
  id             uuid        primary key default gen_random_uuid(),
  user_id        uuid        not null references auth.users(id) on delete cascade,
  amount         numeric(12,2) not null check (amount > 0),
  bank_code      text        not null,
  bank_name      text        not null,
  account_number text        not null,
  account_name   text        not null,
  reference      text        not null unique,   -- our Paystack transfer reference
  recipient_code text,
  transfer_code  text,
  -- processing -> success | failed | reversed
  status         text        not null default 'processing',
  failure_reason text,
  refunded_at    timestamptz,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

create index if not exists withdrawals_user_id_idx on public.withdrawals (user_id, created_at desc);
alter table public.withdrawals enable row level security;

create table if not exists public.airtime_deposits (
  id            uuid        primary key default gen_random_uuid(),
  user_id       uuid        not null references auth.users(id) on delete cascade,
  network       text        not null,           -- mtn | glo | airtel
  amount        numeric(12,2) not null check (amount > 0),
  sender_number text        not null,           -- number the airtime came from
  site_number   text,                           -- our number it was sent to
  vtu_ref       text        not null unique,    -- reference sent to VTUAfrica
  vtu_response  jsonb,                          -- VTUAfrica's answer to convert
  -- pending -> credited | failed
  status        text        not null default 'pending',
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create index if not exists airtime_deposits_user_id_idx on public.airtime_deposits (user_id, created_at desc);
alter table public.airtime_deposits enable row level security;
