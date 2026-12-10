-- =====================================================================
-- FABI IMPARABLE · Migración 0007 · Proyectos desde un mensaje
-- "búscalo" / "haz proyecto" sobre un mensaje → proyecto con ficha,
-- un siguiente paso y opciones (de la búsqueda o de fotos) con estado.
-- Ejecutar DESPUÉS de 0006. Es idempotente.
-- =====================================================================

-- 1. Ficha del proyecto
alter table public.projects
  add column if not exists resumen           text,
  add column if not exists ficha             jsonb not null default '[]'::jsonb,  -- [{ campo, valor }]
  add column if not exists plantilla_nombre  text,                                -- plantilla de preguntas (ej. 'Local')
  add column if not exists consulta_busqueda text,
  add column if not exists ubicacion         jsonb,                               -- { ciudad, region, pais }
  add column if not exists origen_texto      text,                                -- el mensaje original
  add column if not exists ultima_busqueda_at timestamptz;

-- 2. Opciones: cada local, persona o lugar del proyecto
create table if not exists public.project_opciones (
  id                  uuid primary key default gen_random_uuid(),
  user_id             uuid not null default auth.uid() references auth.users (id) on delete cascade,
  project_id          uuid not null references public.projects (id) on delete cascade,
  numero              smallint not null,                          -- para "contacta 1 3" en WhatsApp
  titulo              text not null check (char_length(titulo) between 1 and 200),
  resumen             text,
  precio              text,
  url                 text,
  telefono            text,
  contacto_nombre     text,
  fuente              text not null default 'manual' check (fuente in ('busqueda', 'foto', 'manual')),
  estado              text not null default 'por_contactar'
                        check (estado in ('por_contactar', 'esperando', 'interesa', 'descartado')),
  chat_jid            text,
  incoming_message_id uuid references public.incoming_messages (id) on delete set null,
  task_id             uuid references public.tasks (id) on delete set null,
  respondio_at        timestamptz,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  constraint project_opciones_numero_uniq unique (project_id, numero)
);

create index if not exists project_opciones_project_idx on public.project_opciones (project_id, numero);
create index if not exists project_opciones_chat_idx on public.project_opciones (user_id, chat_jid) where chat_jid is not null;
create index if not exists project_opciones_incoming_idx on public.project_opciones (incoming_message_id);
create index if not exists project_opciones_task_idx on public.project_opciones (task_id);

drop trigger if exists trg_project_opciones_updated on public.project_opciones;
create trigger trg_project_opciones_updated
  before update on public.project_opciones
  for each row execute function public.set_updated_at();

alter table public.project_opciones enable row level security;
drop policy if exists "opciones_all_own" on public.project_opciones;
create policy "opciones_all_own" on public.project_opciones
  for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

do $$ begin
  alter publication supabase_realtime add table public.project_opciones;
exception when duplicate_object or undefined_object then null; end $$;

-- 3. El borrador del Buzón recuerda de qué opción viene
alter table public.incoming_messages
  add column if not exists project_opcion_id uuid references public.project_opciones (id) on delete set null;

-- 4. Memoria corta del chat propio: "búscalo" se aplica a la nota anterior
alter table public.user_settings
  add column if not exists ultima_nota_texto      text,
  add column if not exists ultima_nota_message_id text,
  add column if not exists ultima_nota_at         timestamptz,
  add column if not exists ultimo_proyecto_id     uuid references public.projects (id) on delete set null;

-- 5. Nuevos valores
alter table public.processed_messages drop constraint if exists processed_messages_resultado_check;
alter table public.processed_messages add constraint processed_messages_resultado_check check (resultado in (
  'nota', 'comando', 'contacto', 'proyecto', 'buzon', 'respuesta_propia',
  'ignorado_bucle', 'ignorado_filtro', 'enviado', 'error'));

alter type public.task_origen add value if not exists 'proyecto';
