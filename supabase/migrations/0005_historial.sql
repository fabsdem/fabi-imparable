-- =====================================================================
-- FABI IMPARABLE · Migración 0005 · Revisar el historial de WhatsApp
-- Saca pendientes de tus chats recientes y los guarda como NO urgentes.
-- Ejecutar DESPUÉS de 0004. Es idempotente.
-- =====================================================================

alter type public.task_origen add value if not exists 'historial';

-- El puente elegido es WAHA: queda como valor por defecto para cuentas nuevas
alter table public.user_settings alter column wa_provider set default 'waha';

-- Anti-duplicados: un mismo pendiente del historial (chat + tipo) se crea una sola vez,
-- aunque la revisión se corra varias veces o lo hayas cerrado antes.
alter table public.tasks add column if not exists historial_clave text;
create unique index if not exists tasks_historial_clave_uniq
  on public.tasks (user_id, historial_clave)
  where historial_clave is not null;

-- Registro de cada revisión (para mostrar el resultado en Ajustes y evitar dos a la vez)
create table if not exists public.historial_escaneos (
  id                   uuid primary key default gen_random_uuid(),
  user_id              uuid not null references auth.users (id) on delete cascade,
  estado               text not null default 'en_curso' check (estado in ('en_curso', 'terminado', 'error')),
  dias                 smallint not null default 30,
  chats_revisados      integer not null default 0,
  chats_con_pendientes integer not null default 0,
  pendientes_creados   integer not null default 0,
  error                text,
  iniciado_at          timestamptz not null default now(),
  terminado_at         timestamptz
);

create index if not exists historial_escaneos_user_idx
  on public.historial_escaneos (user_id, iniciado_at desc);
-- Solo una revisión en curso por persona
create unique index if not exists historial_escaneos_en_curso_uniq
  on public.historial_escaneos (user_id) where estado = 'en_curso';

alter table public.historial_escaneos enable row level security;
drop policy if exists "historial_select_own" on public.historial_escaneos;
create policy "historial_select_own" on public.historial_escaneos
  for select to authenticated using (user_id = (select auth.uid()));
