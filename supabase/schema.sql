create table if not exists public.summit_profiles (
 telegram_id bigint primary key, state jsonb not null default '{"routes":[],"focus":null}'::jsonb,
 revision bigint not null default 0, updated_at timestamptz not null default now()
);
create table if not exists public.summit_orders (
 id uuid primary key default gen_random_uuid(), telegram_id bigint not null,
 sku text not null, amount integer not null check(amount > 0),
 status text not null default 'pending' check(status in ('pending','paid')),
 charge_id text unique, created_at timestamptz not null default now()
);
create table if not exists public.summit_entitlements (
 telegram_id bigint not null, sku text not null, primary key(telegram_id,sku)
);
alter table public.summit_profiles enable row level security;
alter table public.summit_orders enable row level security;
alter table public.summit_entitlements enable row level security;
revoke all on public.summit_profiles, public.summit_orders, public.summit_entitlements from anon, authenticated;
grant all on public.summit_profiles, public.summit_orders, public.summit_entitlements to service_role;
create or replace function public.summit_pay(p_order uuid,p_user bigint,p_amount integer,p_charge text)
returns boolean language plpgsql security invoker set search_path=public as $$
declare o public.summit_orders;
begin
 select * into o from public.summit_orders where id=p_order for update;
 if not found or o.telegram_id<>p_user or o.amount<>p_amount then return false; end if;
 if o.status='paid' then return o.charge_id=p_charge; end if;
 update public.summit_orders set status='paid',charge_id=p_charge where id=p_order;
 insert into public.summit_entitlements values(p_user,o.sku) on conflict do nothing;
 return true;
end $$;
revoke all on function public.summit_pay(uuid,bigint,integer,text) from public,anon,authenticated;
grant execute on function public.summit_pay(uuid,bigint,integer,text) to service_role;
-- Additive daily reminder settings. Existing route data remains in summit_profiles.state
-- to preserve compatibility with deployed SummitLog clients.
create table if not exists public.summit_reminders (
 telegram_id bigint primary key,
 timezone_offset integer not null default 0 check(timezone_offset between -720 and 840),
 reminder_time text not null default '20:00' check(reminder_time ~ '^(?:[01][0-9]|2[0-3]):[0-5][0-9]$'),
 reminders_enabled boolean not null default true,
 last_sent_date date,
 updated_at timestamptz not null default now()
);
alter table public.summit_reminders enable row level security;
revoke all on public.summit_reminders from anon, authenticated;
grant all on public.summit_reminders to service_role;
