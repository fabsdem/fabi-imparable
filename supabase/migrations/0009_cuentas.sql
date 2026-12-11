-- =====================================================================
-- FABI IMPARABLE · Migración 0009 · Cuentas (clientes) y WhatsApp de la empresa
-- Cuenta → varios proyectos → varias tareas. En cada proyecto: búsqueda de
-- espacios (estatus y disponibilidad que confirma cada broker) y presentación.
-- Segundo WhatsApp (empresa) para escribir a los brokers.
-- Ejecutar DESPUÉS de 0008. Es idempotente.
-- =====================================================================

-- 1. Cuentas (clientes: Heineken, Decathlon, Mercado Libre…)
create table if not exists public.cuentas (
  id                   uuid primary key default gen_random_uuid(),
  user_id              uuid not null default auth.uid() references auth.users (id) on delete cascade,
  nombre               text not null check (char_length(nombre) between 1 and 60),
  color                text not null default '#7dd3c0',
  notas                text,
  archivado            boolean not null default false,
  orden                int not null default 0,
  ultimo_movimiento_at timestamptz not null default now(),
  created_at           timestamptz not null default now()
);
create unique index if not exists cuentas_nombre_unico on public.cuentas (user_id, lower(nombre));
create index if not exists cuentas_user_idx on public.cuentas (user_id) where not archivado;

alter table public.cuentas enable row level security;
drop policy if exists "cuentas_all_own" on public.cuentas;
create policy "cuentas_all_own" on public.cuentas
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

do $$ begin
  alter publication supabase_realtime add table public.cuentas;
exception when duplicate_object or undefined_object then null; end $$;

-- 2. Cada proyecto puede pertenecer a una cuenta; una tarea también puede ir directo a la cuenta
alter table public.projects add column if not exists cuenta_id uuid references public.cuentas (id) on delete set null;
create index if not exists projects_cuenta_idx on public.projects (cuenta_id);

alter table public.tasks
  add column if not exists cuenta_id uuid references public.cuentas (id) on delete set null,
  -- Parte del trabajo dentro del proyecto: búsqueda de espacios, presentación o general
  add column if not exists etapa text not null default 'general';
do $$ begin
  alter table public.tasks add constraint tasks_etapa_valida check (etapa in ('busqueda', 'presentacion', 'general'));
exception when duplicate_object then null; end $$;
create index if not exists tasks_cuenta_idx on public.tasks (cuenta_id) where cuenta_id is not null;

-- El "último movimiento" de un proyecto también mueve su cuenta
create or replace function public.tocar_cuenta()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.cuenta_id is not null then
    update public.cuentas set ultimo_movimiento_at = now()
    where id = new.cuenta_id and ultimo_movimiento_at < now() - interval '1 minute';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_projects_toca_cuenta on public.projects;
create trigger trg_projects_toca_cuenta
  after insert or update of ultimo_movimiento_at, cuenta_id on public.projects
  for each row execute function public.tocar_cuenta();

drop trigger if exists trg_tasks_toca_cuenta on public.tasks;
create trigger trg_tasks_toca_cuenta
  after insert or update of estado, titulo, cuenta_id on public.tasks
  for each row execute function public.tocar_cuenta();

-- 3. Cada espacio: ¿el broker confirmó que está disponible?
alter table public.project_opciones
  add column if not exists disponible text not null default 'sin_confirmar',
  -- Lo que parece decir la respuesta del broker; ella lo confirma con un toque
  add column if not exists disponible_sugerido text,
  add column if not exists ultima_respuesta text;
do $$ begin
  alter table public.project_opciones add constraint opciones_disponible_valido
    check (disponible in ('si', 'no', 'sin_confirmar'));
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.project_opciones add constraint opciones_disponible_sugerido_valido
    check (disponible_sugerido is null or disponible_sugerido in ('si', 'no'));
exception when duplicate_object then null; end $$;

-- 4. Segundo WhatsApp: el de la empresa (para brokers)
alter table public.user_settings
  add column if not exists wa_empresa_instance text,
  add column if not exists wa_empresa_estado   text not null default 'desconectado',
  add column if not exists wa_empresa_own_jid  text,
  add column if not exists wa_empresa_own_lid  text;
do $$ begin
  alter table public.user_settings add constraint settings_wa_empresa_estado_valido
    check (wa_empresa_estado in ('desconectado', 'esperando_qr', 'conectado'));
exception when duplicate_object then null; end $$;

-- Por qué WhatsApp llegó o debe salir cada mensaje
alter table public.incoming_messages add column if not exists wa_linea text not null default 'personal';
alter table public.tasks add column if not exists wa_linea text not null default 'personal';
do $$ begin
  alter table public.incoming_messages add constraint incoming_wa_linea_valida check (wa_linea in ('personal', 'empresa'));
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.tasks add constraint tasks_wa_linea_valida check (wa_linea in ('personal', 'empresa'));
exception when duplicate_object then null; end $$;

-- 5. Plantilla inicial para brokers (se ajusta en Ajustes > Contactar)
insert into public.plantillas_contacto (user_id, nombre, preguntas)
select s.user_id, 'Broker', array[
  '¿Sigue disponible?',
  '¿Cuántos m2 tiene y en qué precio está (renta o venta)?',
  '¿Qué uso de suelo tiene?',
  '¿Me compartes fotos o la ficha técnica?',
  '¿Comparten comisión?'
]
from public.user_settings s
on conflict do nothing;

-- Tarea para revisar esa plantilla juntas (solo una vez)
insert into public.tasks (user_id, tipo, estado, titulo, primer_paso, urgencia, cuadrante, origen)
select s.user_id, 'accion_propia', 'backlog', 'Redactar el mensaje para brokers',
       'Abrir Ajustes, sección Contactar, y leer la plantilla Broker', 'media', 'in', 'dashboard'
from public.user_settings s
where not exists (select 1 from public.tasks t where t.user_id = s.user_id and t.titulo = 'Redactar el mensaje para brokers');

-- 6. Cuentas iniciales de Fabianna (solo si todavía no tiene ninguna)
insert into public.cuentas (user_id, nombre, color, orden)
select s.user_id, c.nombre, c.color, c.orden
from public.user_settings s
cross join (values
  ('Heineken', '#7dd3c0', 0), ('Decathlon', '#93c5fd', 1), ('Mercado Libre', '#fcd34d', 2),
  ('Ecobbic (Alondra)', '#c4b5fd', 3), ('Lalur', '#fda4af', 4), ('Bruno', '#a1a1aa', 5)
) as c(nombre, color, orden)
where not exists (select 1 from public.cuentas x where x.user_id = s.user_id)
on conflict do nothing;
