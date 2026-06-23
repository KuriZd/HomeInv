-- =====================================================================
-- schema_additions.sql
-- =====================================================================
-- SQL ADITIVO para inventario-casa-api.
--
-- LEE TODO antes de ejecutar. Copia y pega secciones por separado en el
-- editor SQL de Supabase.
--
-- Todas las sentencias son IDEMPOTENTES (IF NOT EXISTS / DO blocks con
-- EXCEPTION). Diseñadas para correrse multiples veces sin error.
--
-- IMPORTANTE para apps publicas:
--   - Se agregan columnas user_id y politicas RLS para que CADA usuario
--     vea SOLO sus propios datos.
--   - SUPABASE_SERVICE_ROLE_KEY BYPASS-EA RLS. Solo usar en backend para
--     tareas internas (no para servir requests del usuario final).
--   - El backend debe usar el JWT del usuario para cada request normal.
--
-- =====================================================================

-- ---------------------------------------------------------------------
-- 0. Extensions
-- ---------------------------------------------------------------------
create extension if not exists "pgcrypto";   -- gen_random_uuid()

-- ---------------------------------------------------------------------
-- 1. products
-- ---------------------------------------------------------------------
create table if not exists public.products (
  id          uuid primary key default gen_random_uuid(),
  barcode     text not null,
  name        text,
  brand       text,
  category    text,
  image_url   text,
  source      text,                    -- 'openfoodfacts' | 'manual' | ...
  raw_data    jsonb,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- 2. locations
-- ---------------------------------------------------------------------
create table if not exists public.locations (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  description text
);

-- ---------------------------------------------------------------------
-- 3. inventory_items
-- ---------------------------------------------------------------------
create table if not exists public.inventory_items (
  id              uuid primary key default gen_random_uuid(),
  product_id      uuid not null references public.products(id) on delete cascade,
  location_id     uuid not null references public.locations(id) on delete restrict,
  quantity        numeric not null default 0 check (quantity >= 0),
  unit            text default 'pieza',
  min_quantity    numeric default 1 check (min_quantity >= 0),
  status          text not null default 'available'
                  check (status in ('available','out_of_stock','broken','expired','discarded')),
  purchase_date   date,
  expiration_date date,
  broken_at       timestamptz,
  notes           text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- 4. inventory_movements
-- ---------------------------------------------------------------------
create table if not exists public.inventory_movements (
  id                  uuid primary key default gen_random_uuid(),
  product_id          uuid not null references public.products(id) on delete cascade,
  inventory_item_id   uuid references public.inventory_items(id) on delete set null,
  movement_type       text not null
                      check (movement_type in
                        ('add','purchase','consume','adjust','broken','expired','discarded','manual_update')),
  quantity            numeric not null,
  note                text,
  created_at          timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- 5. user_id columns (multi-tenant ownership)
-- ---------------------------------------------------------------------
-- Cada fila pertenece al usuario que la creo. Default usa auth.uid()
-- para que el INSERT desde el cliente con JWT no necesite especificarlo.
-- ON DELETE CASCADE = si el usuario se borra, sus datos se borran.

alter table public.products
  add column if not exists user_id uuid references auth.users(id) on delete cascade;
alter table public.products
  alter column user_id set default auth.uid();

alter table public.locations
  add column if not exists user_id uuid references auth.users(id) on delete cascade;
alter table public.locations
  alter column user_id set default auth.uid();

alter table public.inventory_items
  add column if not exists user_id uuid references auth.users(id) on delete cascade;
alter table public.inventory_items
  alter column user_id set default auth.uid();

alter table public.inventory_movements
  add column if not exists user_id uuid references auth.users(id) on delete cascade;
alter table public.inventory_movements
  alter column user_id set default auth.uid();

-- =====================================================================
-- OPCIONAL pero recomendado: hacer user_id NOT NULL una vez que ya no
-- haya filas con user_id null. Si tienes datos existentes sin user_id,
-- asignaselos primero, despues ejecuta:
-- =====================================================================
--   alter table public.products            alter column user_id set not null;
--   alter table public.locations           alter column user_id set not null;
--   alter table public.inventory_items     alter column user_id set not null;
--   alter table public.inventory_movements alter column user_id set not null;
-- =====================================================================

-- ---------------------------------------------------------------------
-- 6. Indices (incluyendo unique compuestos por user_id)
-- ---------------------------------------------------------------------
-- Antes habia unique(barcode) y unique(name) globales. En modo multi-
-- usuario esos chocarian entre distintos usuarios. Reemplazamos por
-- unique (user_id, barcode) y unique (user_id, name).

do $$
begin
  if exists (
    select 1 from pg_constraint
    where conname = 'products_barcode_key'
       or conname = 'products_barcode_unique'
  ) then
    execute (
      select 'alter table public.products drop constraint ' || conname
      from pg_constraint
      where (conname = 'products_barcode_key' or conname = 'products_barcode_unique')
      limit 1
    );
  end if;
end$$;

create unique index if not exists products_user_barcode_unique
  on public.products (user_id, barcode);

do $$
begin
  if exists (
    select 1 from pg_constraint
    where conname = 'locations_name_key'
       or conname = 'locations_name_unique'
  ) then
    execute (
      select 'alter table public.locations drop constraint ' || conname
      from pg_constraint
      where (conname = 'locations_name_key' or conname = 'locations_name_unique')
      limit 1
    );
  end if;
end$$;

create unique index if not exists locations_user_name_unique
  on public.locations (user_id, name);

create unique index if not exists inventory_items_user_product_location_unique
  on public.inventory_items (user_id, product_id, location_id);

create index if not exists idx_products_user            on public.products (user_id);
create index if not exists idx_products_barcode         on public.products (barcode);
create index if not exists idx_locations_user           on public.locations (user_id);
create index if not exists idx_inventory_user           on public.inventory_items (user_id);
create index if not exists idx_inventory_product        on public.inventory_items (product_id);
create index if not exists idx_inventory_location       on public.inventory_items (location_id);
create index if not exists idx_inventory_status         on public.inventory_items (status);
create index if not exists idx_movements_user           on public.inventory_movements (user_id);
create index if not exists idx_movements_product        on public.inventory_movements (product_id);
create index if not exists idx_movements_item           on public.inventory_movements (inventory_item_id);
create index if not exists idx_movements_type           on public.inventory_movements (movement_type);

-- ---------------------------------------------------------------------
-- 7. updated_at trigger
-- ---------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

do $$
begin
  if not exists (select 1 from pg_trigger where tgname = 'products_set_updated_at') then
    create trigger products_set_updated_at
      before update on public.products
      for each row execute function public.set_updated_at();
  end if;

  if not exists (select 1 from pg_trigger where tgname = 'inventory_items_set_updated_at') then
    create trigger inventory_items_set_updated_at
      before update on public.inventory_items
      for each row execute function public.set_updated_at();
  end if;
end$$;

-- =====================================================================
-- 8. ROW LEVEL SECURITY (RLS)
-- =====================================================================
-- Activa RLS y restringe cada operacion a filas donde
--   user_id = auth.uid()
-- El SERVICE_ROLE_KEY bypassea RLS (necesario para tareas admin).
-- =====================================================================

alter table public.products            enable row level security;
alter table public.locations           enable row level security;
alter table public.inventory_items     enable row level security;
alter table public.inventory_movements enable row level security;

-- ----- products -----------------------------------------------------
do $$ begin
  create policy "products_owner_select" on public.products
    for select using (user_id = auth.uid());
exception when duplicate_object then null; end $$;

do $$ begin
  create policy "products_owner_insert" on public.products
    for insert with check (user_id = auth.uid());
exception when duplicate_object then null; end $$;

do $$ begin
  create policy "products_owner_update" on public.products
    for update using (user_id = auth.uid()) with check (user_id = auth.uid());
exception when duplicate_object then null; end $$;

do $$ begin
  create policy "products_owner_delete" on public.products
    for delete using (user_id = auth.uid());
exception when duplicate_object then null; end $$;

-- ----- locations ----------------------------------------------------
do $$ begin
  create policy "locations_owner_select" on public.locations
    for select using (user_id = auth.uid());
exception when duplicate_object then null; end $$;

do $$ begin
  create policy "locations_owner_insert" on public.locations
    for insert with check (user_id = auth.uid());
exception when duplicate_object then null; end $$;

do $$ begin
  create policy "locations_owner_update" on public.locations
    for update using (user_id = auth.uid()) with check (user_id = auth.uid());
exception when duplicate_object then null; end $$;

do $$ begin
  create policy "locations_owner_delete" on public.locations
    for delete using (user_id = auth.uid());
exception when duplicate_object then null; end $$;

-- ----- inventory_items ----------------------------------------------
do $$ begin
  create policy "items_owner_select" on public.inventory_items
    for select using (user_id = auth.uid());
exception when duplicate_object then null; end $$;

do $$ begin
  create policy "items_owner_insert" on public.inventory_items
    for insert with check (user_id = auth.uid());
exception when duplicate_object then null; end $$;

do $$ begin
  create policy "items_owner_update" on public.inventory_items
    for update using (user_id = auth.uid()) with check (user_id = auth.uid());
exception when duplicate_object then null; end $$;

do $$ begin
  create policy "items_owner_delete" on public.inventory_items
    for delete using (user_id = auth.uid());
exception when duplicate_object then null; end $$;

-- ----- inventory_movements ------------------------------------------
do $$ begin
  create policy "movements_owner_select" on public.inventory_movements
    for select using (user_id = auth.uid());
exception when duplicate_object then null; end $$;

do $$ begin
  create policy "movements_owner_insert" on public.inventory_movements
    for insert with check (user_id = auth.uid());
exception when duplicate_object then null; end $$;

-- (movimientos son inmutables: sin update ni delete por diseno)
