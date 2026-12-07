-- Hörakustik Daugsch · Portal – Geräte-Datenbank (Excel-Import)
-- Alle Hörgeräte aus Hersteller-Preislisten. Was offiziell angeboten wird,
-- kommt per „Ins Portfolio“ in die Tabelle devices (Preisübersicht, Beratung, Broschüre).
-- Kann gefahrlos erneut ausgeführt werden.

create table if not exists public.device_catalog (
  id            uuid primary key default gen_random_uuid(),
  manufacturer  text not null,
  model         text not null,
  form          text,
  article_no    text,
  ek            numeric,
  source        text,
  imported_at   timestamptz not null default now()
);
alter table public.device_catalog add column if not exists category text;
alter table public.device_catalog add column if not exists note text;
create index if not exists device_catalog_man_idx on public.device_catalog (lower(manufacturer), lower(model));

-- Verknüpfung Portfolio-Gerät ↔ Datenbank-Eintrag
alter table public.devices add column if not exists catalog_id uuid references public.device_catalog(id) on delete set null;

-- Rechte: nur angemeldete Team-Mitglieder
grant select, insert, update, delete on public.device_catalog to authenticated;
revoke all on public.device_catalog from anon;
alter table public.device_catalog enable row level security;
drop policy if exists "Team liest" on public.device_catalog;
drop policy if exists "Team schreibt" on public.device_catalog;
create policy "Team liest" on public.device_catalog for select to authenticated using (true);
create policy "Team schreibt" on public.device_catalog for all to authenticated using (true) with check (true);
