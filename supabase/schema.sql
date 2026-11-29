-- =====================================================================
--  SUMBANAN HAMPAKERS PICKLEBALL CLUB — Online Registration
--  Supabase schema. Paste ALL of this into Supabase → SQL Editor → Run.
--  Safe to run again (it uses IF NOT EXISTS / OR REPLACE).
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------- TABLES ----------------------------------------------------

create table if not exists public.settings (
  id            int primary key default 1 check (id = 1),
  club_name     text default 'Sumbanan Hampakers Pickleball Club',
  gcash_name    text,
  gcash_number  text,
  contact       text,
  facebook      text,
  announcement  text,
  waiver        text default 'I am physically fit to play. I join at my own risk and will not hold the club, organizers or venue liable for any injury or loss. I allow the club to take photos/videos for Sumbanan TV and club pages.',
  updated_at    timestamptz default now()
);
insert into public.settings (id) values (1) on conflict (id) do nothing;

create table if not exists public.admins (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  name       text,
  created_at timestamptz default now()
);

create table if not exists public.events (
  id            uuid primary key default gen_random_uuid(),
  type          text not null default 'open_play'
                check (type in ('open_play','tournament','clinic','other')),
  title         text not null,
  description   text,
  venue         text,
  event_date    date not null,
  start_time    time,
  end_time      time,
  fee           numeric(10,2) default 0,
  slots         int default 0,          -- 0 = unlimited (for doubles: number of teams)
  reg_deadline  timestamptz,
  categories    text[] default '{}',    -- e.g. {Men's Doubles, Mixed Doubles}
  doubles       boolean default false,  -- true = partner is required
  status        text not null default 'open'
                check (status in ('draft','open','closed','done')),
  created_at    timestamptz default now()
);

create table if not exists public.registrations (
  id               uuid primary key default gen_random_uuid(),
  ref_code         text unique not null,
  event_id         uuid not null references public.events(id) on delete cascade,
  full_name        text not null,
  nickname         text,
  gender           text,
  age              int,
  contact          text not null,
  email            text,
  address          text,
  skill            int default 1 check (skill between 1 and 6),
  category         text,
  partner_name     text,
  partner_contact  text,
  payment_method   text,               -- cash / gcash
  payment_ref      text,               -- GCash reference no.
  paid             boolean default false,
  status           text not null default 'registered'
                   check (status in ('registered','confirmed','waitlist','cancelled')),
  checked_in       boolean default false,
  checked_in_at    timestamptz,
  notes            text,
  admin_notes      text,
  created_at       timestamptz default now()
);
create index if not exists registrations_event_idx on public.registrations(event_id);

-- ---------- HELPERS ---------------------------------------------------

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from admins where user_id = auth.uid());
$$;

-- 0917-123-4567 / +63 917 123 4567 / 09171234567  →  9171234567
create or replace function public.norm_contact(t text) returns text
language sql immutable as $$
  select right(regexp_replace(coalesce(t,''), '\D', '', 'g'), 10);
$$;

-- ---------- ROW LEVEL SECURITY ----------------------------------------

alter table public.settings      enable row level security;
alter table public.admins        enable row level security;
alter table public.events        enable row level security;
alter table public.registrations enable row level security;

drop policy if exists settings_read   on public.settings;
drop policy if exists settings_update on public.settings;
create policy settings_read   on public.settings for select using (true);
create policy settings_update on public.settings for update using (is_admin()) with check (is_admin());

drop policy if exists admins_read on public.admins;
create policy admins_read on public.admins for select using (is_admin());

drop policy if exists events_read   on public.events;
drop policy if exists events_insert on public.events;
drop policy if exists events_update on public.events;
drop policy if exists events_delete on public.events;
create policy events_read   on public.events for select using (status <> 'draft' or is_admin());
create policy events_insert on public.events for insert with check (is_admin());
create policy events_update on public.events for update using (is_admin()) with check (is_admin());
create policy events_delete on public.events for delete using (is_admin());

-- Players never read/write the registrations table directly.
-- They go through the functions below (which hide other players' contact info).
drop policy if exists regs_admin on public.registrations;
create policy regs_admin on public.registrations for all using (is_admin()) with check (is_admin());

-- ---------- TABLE PERMISSIONS ----------------------------------------
-- Newer Supabase projects don't open new tables to the website automatically.
-- These grants let the site reach the tables; the RLS rules above still decide
-- exactly who can see or change each row.
grant usage on schema public to anon, authenticated;
grant select on public.settings, public.events to anon, authenticated;
grant update on public.settings to authenticated;
grant insert, update, delete on public.events to authenticated;
grant select, insert, update, delete on public.registrations to authenticated;
grant select on public.admins to authenticated;

-- ---------- PUBLIC FUNCTIONS (used by the website) --------------------

-- Slot counts for every visible event
create or replace function public.event_stats()
returns table (event_id uuid, taken int, waitlist int, checked_in int)
language sql stable security definer set search_path = public as $$
  select e.id,
         (count(r.id) filter (where r.status in ('registered','confirmed')))::int,
         (count(r.id) filter (where r.status = 'waitlist'))::int,
         (count(r.id) filter (where r.checked_in))::int
  from events e
  left join registrations r on r.event_id = e.id
  where e.status <> 'draft' or is_admin()
  group by e.id;
$$;

-- Register a player (checks slots, deadline, duplicates; makes the reference code)
create or replace function public.register_player(p jsonb)
returns table (code text, reg_status text)
language plpgsql security definer set search_path = public as $$
declare
  ev        events%rowtype;
  v_admin   boolean := is_admin();
  v_contact text    := trim(coalesce(p->>'contact',''));
  v_cat     text    := nullif(trim(coalesce(p->>'category','')),'');
  v_taken   int;
  v_code    text;
  v_status  text;
  v_in      boolean := v_admin and coalesce((p->>'checked_in')::boolean,false);
  i         int;
begin
  select * into ev from events where id = (p->>'event_id')::uuid for update;
  if not found then raise exception 'Event not found.'; end if;

  if not v_admin then
    if ev.status <> 'open' then raise exception 'Registration for this event is closed.'; end if;
    if ev.reg_deadline is not null and now() > ev.reg_deadline then
      raise exception 'Registration deadline has passed.'; end if;
    if ev.event_date < (now() at time zone 'Asia/Manila')::date then
      raise exception 'This event is already finished.'; end if;
  end if;

  if length(trim(coalesce(p->>'full_name',''))) < 2 then raise exception 'Please enter your full name.'; end if;
  if length(norm_contact(v_contact)) < 10 then raise exception 'Please enter a valid mobile number.'; end if;
  if coalesce(array_length(ev.categories,1),0) > 0 and v_cat is null then
    raise exception 'Please choose a category.'; end if;
  if ev.doubles and not v_admin and coalesce(trim(p->>'partner_name'),'') = '' then
    raise exception 'Partner name is required for this event.'; end if;

  if exists (select 1 from registrations r
             where r.event_id = ev.id and r.status <> 'cancelled'
               and norm_contact(r.contact) = norm_contact(v_contact)
               and coalesce(r.category,'') = coalesce(v_cat,'')) then
    raise exception 'This mobile number is already registered for this event%.',
      case when v_cat is not null then ' (' || v_cat || ')' else '' end;
  end if;

  select count(*) into v_taken from registrations r
   where r.event_id = ev.id and r.status in ('registered','confirmed');
  v_status := case when coalesce(ev.slots,0) > 0 and v_taken >= ev.slots then 'waitlist' else 'registered' end;

  loop
    v_code := 'SH-';
    for i in 1..6 loop
      v_code := v_code || substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 1 + floor(random()*32)::int, 1);
    end loop;
    exit when not exists (select 1 from registrations r where r.ref_code = v_code);
  end loop;

  insert into registrations (ref_code, event_id, full_name, nickname, gender, age, contact, email, address,
                             skill, category, partner_name, partner_contact, payment_method, payment_ref,
                             notes, status, paid, checked_in, checked_in_at)
  values (v_code, ev.id, trim(p->>'full_name'), nullif(trim(p->>'nickname'),''), nullif(p->>'gender',''),
          nullif(p->>'age','')::int, v_contact, nullif(trim(p->>'email'),''), nullif(trim(p->>'address'),''),
          least(6, greatest(1, coalesce(nullif(p->>'skill','')::int, 1))), v_cat,
          nullif(trim(p->>'partner_name'),''), nullif(trim(p->>'partner_contact'),''),
          nullif(p->>'payment_method',''), nullif(trim(p->>'payment_ref'),''), nullif(trim(p->>'notes'),''),
          v_status,
          v_admin and coalesce((p->>'paid')::boolean,false),
          v_in, case when v_in then now() end);

  return query select v_code, v_status;
end $$;

-- Player list shown publicly (first name / nickname only — no contact numbers)
create or replace function public.public_roster(e_id uuid)
returns table (display_name text, skill int, category text, partner text, reg_status text)
language sql stable security definer set search_path = public as $$
  select coalesce(nullif(r.nickname,''), split_part(trim(r.full_name),' ',1)),
         r.skill, r.category,
         nullif(split_part(trim(coalesce(r.partner_name,'')),' ',1),''),
         r.status
  from registrations r join events e on e.id = r.event_id
  where r.event_id = e_id and r.status <> 'cancelled' and e.status <> 'draft'
  order by (r.status = 'waitlist'), r.created_at;
$$;

-- "My Registration" lookup: needs BOTH the reference code and the mobile number
create or replace function public.check_registration(p_code text, p_contact text)
returns table (code text, full_name text, reg_status text, paid boolean, checked_in boolean,
               category text, partner_name text, skill int, payment_method text,
               event_title text, event_type text, event_date date, start_time time,
               venue text, fee numeric, registered_at timestamptz)
language sql stable security definer set search_path = public as $$
  select r.ref_code, r.full_name, r.status, r.paid, r.checked_in, r.category, r.partner_name,
         r.skill, r.payment_method, e.title, e.type, e.event_date, e.start_time, e.venue, e.fee, r.created_at
  from registrations r join events e on e.id = r.event_id
  where upper(r.ref_code) = upper(trim(p_code))
    and length(norm_contact(p_contact)) >= 10
    and norm_contact(r.contact) = norm_contact(p_contact);
$$;

-- Player cancels their own slot; the first waitlisted player moves up automatically
create or replace function public.cancel_registration(p_code text, p_contact text)
returns boolean
language plpgsql security definer set search_path = public as $$
declare v_event uuid; v_slots int; v_taken int;
begin
  update registrations r set status = 'cancelled'
   where upper(r.ref_code) = upper(trim(p_code))
     and norm_contact(r.contact) = norm_contact(p_contact)
     and length(norm_contact(p_contact)) >= 10
     and r.status <> 'cancelled' and not r.checked_in
  returning r.event_id into v_event;
  if v_event is null then raise exception 'Registration not found or can no longer be cancelled.'; end if;

  select slots into v_slots from events where id = v_event;
  select count(*) into v_taken from registrations
   where event_id = v_event and status in ('registered','confirmed');
  if coalesce(v_slots,0) = 0 or v_taken < v_slots then
    update registrations set status = 'registered'
     where id = (select id from registrations where event_id = v_event and status = 'waitlist'
                 order by created_at limit 1);
  end if;
  return true;
end $$;

grant execute on function public.is_admin(), public.event_stats(), public.register_player(jsonb),
  public.public_roster(uuid), public.check_registration(text,text), public.cancel_registration(text,text)
  to anon, authenticated;

-- Live updates on the admin check-in screen
do $$ begin
  alter publication supabase_realtime add table public.registrations;
exception when others then null; end $$;

-- =====================================================================
--  LAST STEP — make yourself an admin.
--  1) Supabase → Authentication → Users → "Add user" (email + password,
--     tick "Auto Confirm User").
--  2) Change the email below, then run just these 2 lines:
--
--  insert into public.admins (user_id, name)
--  select id, 'Ernie' from auth.users where email = 'YOUR_EMAIL@gmail.com';
-- =====================================================================
