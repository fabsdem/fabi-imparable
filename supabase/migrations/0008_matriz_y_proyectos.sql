-- =====================================================================
-- FABI IMPARABLE · Migración 0008 · Página principal nueva
-- Brain Drop + matriz urgente/importante, proyectos de Trabajo (CREX)
-- y Personales con importancia y "último movimiento", y #proyecto en WhatsApp.
-- Ejecutar DESPUÉS de 0007. Es idempotente.
-- =====================================================================

-- 1. Cuadrante de cada tarea (matriz de Eisenhower)
--    ui = urgente e importante · in = importante, poco urgente
--    un = urgente, poco importante · nn = ni urgente ni importante
alter table public.tasks add column if not exists cuadrante text;
do $$ begin
  alter table public.tasks add constraint tasks_cuadrante_valido check (cuadrante in ('ui', 'in', 'un', 'nn'));
exception when duplicate_object then null; end $$;

-- Las tareas que ya existían se acomodan según su urgencia (se puede cambiar en la app)
update public.tasks
set cuadrante = case urgencia when 'alta' then 'ui' when 'media' then 'in' else 'nn' end
where cuadrante is null and estado in ('backlog', 'hoy', 'esperando');

-- 2. Proyectos: área, importancia y último movimiento
alter table public.projects
  add column if not exists area                 text not null default 'personal',
  add column if not exists importancia          text not null default 'media',
  add column if not exists ultimo_movimiento_at timestamptz not null default now();

do $$ begin
  alter table public.projects add constraint projects_area_valida check (area in ('trabajo', 'personal'));
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.projects add constraint projects_importancia_valida check (importancia in ('alta', 'media', 'baja'));
exception when duplicate_object then null; end $$;

-- Cada vez que se mueve algo del proyecto (tarea u opción), se actualiza su "último movimiento"
create or replace function public.tocar_proyecto()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.project_id is not null then
    update public.projects set ultimo_movimiento_at = now()
    where id = new.project_id and ultimo_movimiento_at < now() - interval '1 minute';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_tasks_toca_proyecto on public.tasks;
create trigger trg_tasks_toca_proyecto
  after insert or update of estado, titulo, project_id, cuadrante on public.tasks
  for each row execute function public.tocar_proyecto();

drop trigger if exists trg_opciones_toca_proyecto on public.project_opciones;
create trigger trg_opciones_toca_proyecto
  after insert or update of estado, respondio_at on public.project_opciones
  for each row execute function public.tocar_proyecto();

-- Realtime para que el panel de proyectos se actualice solo
do $$ begin
  alter publication supabase_realtime add table public.projects;
exception when duplicate_object or undefined_object then null; end $$;

-- 3. "mover a #crex" en WhatsApp mueve la última tarea creada
alter table public.user_settings
  add column if not exists ultima_tarea_id uuid references public.tasks (id) on delete set null;

-- 4. Nuevo origen
alter type public.task_origen add value if not exists 'brain_drop';
