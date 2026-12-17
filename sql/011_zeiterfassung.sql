-- 011 Arbeitszeiterfassung
-- Stempelungen werden nie gelöscht oder überschrieben. Die Uhrzeit einer Stempelung setzt der Server.
-- Nachträge (Mitarbeiter, max. 7 Tage zurück) und Korrekturen (Chef) brauchen einen Grund.
-- Falsche Einträge werden nur storniert (mit Grund); jede Aktion landet im Änderungsprotokoll.

-- Wer wird erfasst, wer verwaltet
create table if not exists public.time_staff (
  user_id    uuid primary key references auth.users(id) on delete restrict,
  is_admin   boolean not null default false,
  tracked    boolean not null default true,
  minijob    boolean not null default false,
  updated_at timestamptz not null default now()
);
insert into public.time_staff (user_id, is_admin, tracked)
  select id, true, false from auth.users where lower(email) = 'hallo@hoerakustik-daugsch.de'
  on conflict (user_id) do update set is_admin = true, tracked = false;

create or replace function public.time_is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select is_admin from public.time_staff where user_id = auth.uid()), false)
$$;

-- Stempelungen
create table if not exists public.time_punches (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users(id) on delete restrict,
  kind        text not null check (kind in ('in','out','pause_start','pause_end')),
  at          timestamptz not null default now(),
  source      text not null default 'stempel' check (source in ('stempel','nachtrag','korrektur')),
  reason      text,
  created_by  uuid not null default auth.uid(),
  created_at  timestamptz not null default now(),
  voided_at   timestamptz,
  voided_by   uuid,
  void_reason text
);
create index if not exists time_punches_user_at on public.time_punches (user_id, at);

-- Änderungsprotokoll (nur per Trigger beschreibbar)
create table if not exists public.time_audit (
  id        bigserial primary key,
  punch_id  uuid not null,
  user_id   uuid not null,
  action    text not null,
  by_user   uuid,
  at        timestamptz not null default now(),
  data      jsonb not null
);

create or replace function public.time_punch_before_insert() returns trigger
language plpgsql security definer set search_path = public as $$
declare last_kind text; adm boolean := public.time_is_admin();
begin
  if auth.uid() is null then raise exception 'Nicht angemeldet'; end if;
  new.id := coalesce(new.id, gen_random_uuid());
  new.created_by := auth.uid();
  new.created_at := now();
  new.voided_at := null; new.voided_by := null; new.void_reason := null;
  new.reason := nullif(btrim(coalesce(new.reason,'')), '');

  if new.source = 'stempel' then
    if new.user_id <> auth.uid() then raise exception 'Stempeln nur für sich selbst'; end if;
    new.at := now();
    new.reason := null;
    select kind into last_kind from public.time_punches
      where user_id = new.user_id and voided_at is null and at <= now()
      order by at desc, created_at desc limit 1;
    if new.kind = 'in' and coalesce(last_kind,'out') <> 'out' then
      raise exception 'Du bist bereits eingestempelt.';
    elsif new.kind = 'out' and coalesce(last_kind,'out') = 'out' then
      raise exception 'Du bist nicht eingestempelt.';
    elsif new.kind = 'pause_start' and coalesce(last_kind,'out') not in ('in','pause_end') then
      raise exception 'Pause geht nur während der Arbeitszeit.';
    elsif new.kind = 'pause_end' and coalesce(last_kind,'out') <> 'pause_start' then
      raise exception 'Es läuft keine Pause.';
    end if;
  elsif new.source = 'nachtrag' then
    if new.user_id <> auth.uid() and not adm then raise exception 'Nachtrag nur für sich selbst'; end if;
    if new.reason is null or length(new.reason) < 3 then raise exception 'Bitte einen Grund für den Nachtrag angeben.'; end if;
    if new.at > now() + interval '1 minute' then raise exception 'Nachträge können nicht in der Zukunft liegen.'; end if;
    if not adm and new.at < now() - interval '7 days' then
      raise exception 'Nachträge sind nur für die letzten 7 Tage möglich. Bitte den Chef ansprechen.';
    end if;
  elsif new.source = 'korrektur' then
    if not adm then raise exception 'Korrekturen darf nur der Chef eintragen.'; end if;
    if new.reason is null or length(new.reason) < 3 then raise exception 'Bitte einen Grund für die Korrektur angeben.'; end if;
    if new.at > now() + interval '1 minute' then raise exception 'Korrekturen können nicht in der Zukunft liegen.'; end if;
  end if;
  return new;
end $$;

create or replace function public.time_punch_before_update() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.voided_at is not null then raise exception 'Dieser Eintrag ist bereits storniert.'; end if;
  if new.user_id is distinct from old.user_id or new.kind is distinct from old.kind or new.at is distinct from old.at
     or new.source is distinct from old.source or new.reason is distinct from old.reason
     or new.created_by is distinct from old.created_by or new.created_at is distinct from old.created_at then
    raise exception 'Stempelungen können nicht geändert, nur storniert werden.';
  end if;
  new.void_reason := nullif(btrim(coalesce(new.void_reason,'')), '');
  if new.void_reason is null or length(new.void_reason) < 3 then raise exception 'Bitte einen Grund für die Stornierung angeben.'; end if;
  new.voided_at := now();
  new.voided_by := auth.uid();
  return new;
end $$;

create or replace function public.time_punch_audit() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.time_audit (punch_id, user_id, action, by_user, data)
  values (new.id, new.user_id, case when tg_op = 'INSERT' then 'angelegt' else 'storniert' end, auth.uid(), to_jsonb(new));
  return new;
end $$;

drop trigger if exists time_punch_bi on public.time_punches;
drop trigger if exists time_punch_bu on public.time_punches;
drop trigger if exists time_punch_au on public.time_punches;
create trigger time_punch_bi before insert on public.time_punches for each row execute function public.time_punch_before_insert();
create trigger time_punch_bu before update on public.time_punches for each row execute function public.time_punch_before_update();
create trigger time_punch_au after insert or update on public.time_punches for each row execute function public.time_punch_audit();

-- Rechte: niemand darf löschen
revoke all on public.time_staff, public.time_punches, public.time_audit from anon;
revoke all on public.time_punches, public.time_audit from authenticated;
grant select, insert, update on public.time_staff to authenticated;
grant select, insert, update on public.time_punches to authenticated;
grant select on public.time_audit to authenticated;

alter table public.time_staff   enable row level security;
alter table public.time_punches enable row level security;
alter table public.time_audit   enable row level security;

drop policy if exists "Team liest Zeit-Einstellungen" on public.time_staff;
drop policy if exists "Chef legt Zeit-Einstellungen an" on public.time_staff;
drop policy if exists "Chef ändert Zeit-Einstellungen" on public.time_staff;
create policy "Team liest Zeit-Einstellungen"   on public.time_staff for select to authenticated using (true);
create policy "Chef legt Zeit-Einstellungen an" on public.time_staff for insert to authenticated with check (public.time_is_admin());
create policy "Chef ändert Zeit-Einstellungen"  on public.time_staff for update to authenticated using (public.time_is_admin()) with check (public.time_is_admin());

drop policy if exists "Eigene Zeiten oder Chef lesen" on public.time_punches;
drop policy if exists "Eigene Zeiten stempeln" on public.time_punches;
drop policy if exists "Chef storniert" on public.time_punches;
create policy "Eigene Zeiten oder Chef lesen" on public.time_punches for select to authenticated using (user_id = auth.uid() or public.time_is_admin());
create policy "Eigene Zeiten stempeln" on public.time_punches for insert to authenticated with check (user_id = auth.uid() or public.time_is_admin());
create policy "Chef storniert" on public.time_punches for update to authenticated using (public.time_is_admin()) with check (public.time_is_admin());

drop policy if exists "Protokoll lesen" on public.time_audit;
create policy "Protokoll lesen" on public.time_audit for select to authenticated using (user_id = auth.uid() or public.time_is_admin());

-- Live-Aktualisierung
do $$ begin
  alter publication supabase_realtime add table public.time_punches;
exception when others then null; end $$;
