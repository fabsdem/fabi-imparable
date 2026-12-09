-- FABI IMPARABLE · Etapa 2 · Columnas extra que usa el backend
-- Ejecutar DESPUÉS de 0001_schema.sql. Es idempotente.

-- Seguimiento: marca cuando el contacto escribió de nuevo (Fabi decide si cerrarlo)
alter table public.tasks
  add column if not exists contacto_respondio_at timestamptz;

-- Buzón: la tarea sugerida por la IA y la prioridad de la tarjeta
alter table public.incoming_messages
  add column if not exists sugerencia_tarea jsonb,
  add column if not exists prioridad text not null default 'normal';

do $$ begin
  alter table public.incoming_messages
    add constraint incoming_prioridad_valida check (prioridad in ('normal', 'alta'));
exception when duplicate_object then null; end $$;

create index if not exists incoming_user_chat_pendientes_idx
  on public.incoming_messages (user_id, chat_jid) where estado = 'pendiente';

-- La vista se recrea para incluir la columna nueva de tasks (t.*)
drop view if exists public.v_seguimientos;
create view public.v_seguimientos
with (security_invoker = true) as
select
  t.*,
  greatest(0, floor(extract(epoch from (now() - t.esperando_desde)) / 86400))::int as dias_esperando,
  p.nombre as proyecto_nombre
from public.tasks t
left join public.projects p on p.id = t.project_id
where t.estado = 'esperando';
