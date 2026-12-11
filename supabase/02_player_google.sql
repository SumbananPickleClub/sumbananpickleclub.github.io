-- =====================================================================
--  02 — GOOGLE SIGN-IN FOR PLAYERS
--  Run this ONCE in Supabase → SQL Editor (after schema.sql).
--  Safe to run again.
-- =====================================================================

-- Link a registration to the Google account that made it (guests stay null)
alter table public.registrations
  add column if not exists user_id uuid references auth.users(id) on delete set null;
create index if not exists registrations_user_idx on public.registrations(user_id);

-- Each signed-in player's saved details (auto-fills the form next time)
create table if not exists public.player_profiles (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  full_name  text,
  nickname   text,
  gender     text,
  age        int,
  contact    text,
  email      text,
  address    text,
  skill      int check (skill between 1 and 6),
  updated_at timestamptz default now()
);
alter table public.player_profiles enable row level security;
drop policy if exists profiles_own   on public.player_profiles;
drop policy if exists profiles_admin on public.player_profiles;
create policy profiles_own   on public.player_profiles for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy profiles_admin on public.player_profiles for select using (is_admin());
grant select, insert, update on public.player_profiles to authenticated;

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
  v_walkin  boolean := v_admin and coalesce((p->>'_admin')::boolean,false);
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
                             notes, status, paid, checked_in, checked_in_at, user_id)
  values (v_code, ev.id, trim(p->>'full_name'), nullif(trim(p->>'nickname'),''), nullif(p->>'gender',''),
          nullif(p->>'age','')::int, v_contact, nullif(trim(p->>'email'),''), nullif(trim(p->>'address'),''),
          least(6, greatest(1, coalesce(nullif(p->>'skill','')::int, 1))), v_cat,
          nullif(trim(p->>'partner_name'),''), nullif(trim(p->>'partner_contact'),''),
          nullif(p->>'payment_method',''), nullif(trim(p->>'payment_ref'),''), nullif(trim(p->>'notes'),''),
          v_status,
          v_admin and coalesce((p->>'paid')::boolean,false),
          v_in, case when v_in then now() end,
          case when v_walkin then null else auth.uid() end);

  return query select v_code, v_status;
end $$;

-- All registrations of the signed-in player
create or replace function public.my_registrations()
returns table (code text, contact text, full_name text, reg_status text, paid boolean, checked_in boolean,
               category text, partner_name text, skill int, payment_method text,
               event_id uuid, event_title text, event_type text, event_date date, start_time time,
               venue text, fee numeric, registered_at timestamptz)
language sql stable security definer set search_path = public as $$
  select r.ref_code, r.contact, r.full_name, r.status, r.paid, r.checked_in, r.category, r.partner_name,
         r.skill, r.payment_method, e.id, e.title, e.type, e.event_date, e.start_time, e.venue, e.fee, r.created_at
  from registrations r join events e on e.id = r.event_id
  where auth.uid() is not null and r.user_id = auth.uid()
  order by e.event_date desc, r.created_at desc;
$$;

grant execute on function public.register_player(jsonb), public.my_registrations() to anon, authenticated;
