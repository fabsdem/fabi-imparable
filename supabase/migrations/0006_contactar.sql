-- =====================================================================
-- FABI IMPARABLE · Migración 0006 · Contactar a un número (desde una foto o un texto)
-- "Contáctalo para el local" + foto del letrero → borrador en el Buzón
-- con las preguntas de la plantilla. Nunca se envía sin tu OK.
-- Ejecutar DESPUÉS de 0005. Es idempotente.
-- =====================================================================

-- 1. Plantillas de preguntas (ej. "Local": disponibilidad, uso de suelo, renta, comisión)
create table if not exists public.plantillas_contacto (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  nombre      text not null check (char_length(nombre) between 1 and 40),
  preguntas   text[] not null default '{}' check (cardinality(preguntas) <= 10),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create unique index if not exists plantillas_contacto_nombre_uniq
  on public.plantillas_contacto (user_id, lower(nombre));

drop trigger if exists trg_plantillas_updated on public.plantillas_contacto;
create trigger trg_plantillas_updated
  before update on public.plantillas_contacto
  for each row execute function public.set_updated_at();

alter table public.plantillas_contacto enable row level security;
drop policy if exists "plantillas_all_own" on public.plantillas_contacto;
create policy "plantillas_all_own" on public.plantillas_contacto
  for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- Plantilla "Local" para quien ya tiene cuenta
insert into public.plantillas_contacto (user_id, nombre, preguntas)
select u.id, 'Local', array['¿Sigue disponible?', '¿Qué uso de suelo tiene?', '¿Me confirmas el precio de la renta?', '¿Comparten comisión?']
from auth.users u
on conflict do nothing;

-- …y para cuentas nuevas
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.user_settings (user_id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'name', split_part(new.email, '@', 1)))
  on conflict (user_id) do nothing;
  insert into public.plantillas_contacto (user_id, nombre, preguntas)
  values (new.id, 'Local', array['¿Sigue disponible?', '¿Qué uso de suelo tiene?', '¿Me confirmas el precio de la renta?', '¿Comparten comisión?'])
  on conflict do nothing;
  return new;
end;
$$;

-- 2. El Buzón también guarda primeros mensajes a contactos nuevos
alter table public.incoming_messages
  add column if not exists tipo_buzon text not null default 'respuesta',
  add column if not exists plantilla_preguntas text[];

do $$ begin
  alter table public.incoming_messages
    add constraint incoming_tipo_buzon_valido check (tipo_buzon in ('respuesta', 'contacto_nuevo'));
exception when duplicate_object then null; end $$;

alter type public.task_origen add value if not exists 'contacto_nuevo';

-- 3. Nuevo resultado posible en processed_messages
alter table public.processed_messages drop constraint if exists processed_messages_resultado_check;
alter table public.processed_messages add constraint processed_messages_resultado_check check (resultado in (
  'nota', 'comando', 'contacto', 'buzon', 'respuesta_propia',
  'ignorado_bucle', 'ignorado_filtro', 'enviado', 'error'));
