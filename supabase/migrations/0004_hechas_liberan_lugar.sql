-- =====================================================================
-- FABI IMPARABLE · Migración 0004 · Las tareas hechas liberan su lugar en Hoy
-- Antes: máximo 3 tareas por día, contando las ya hechas.
-- Ahora: máximo 3 PENDIENTES a la vez en Hoy. Si terminas una, su lugar
--        queda libre y puedes subir otra. Las hechas siguen apareciendo
--        como "Hechas hoy" (conservan hoy_fecha).
-- Ejecutar DESPUÉS de 0003_etapa3.sql. Es idempotente.
-- =====================================================================

-- 1. La regla de coherencia ya no exige lugar a las hechas
alter table public.tasks drop constraint if exists tasks_hoy_coherente;
alter table public.tasks add constraint tasks_hoy_coherente check (
  (hoy_slot is null or hoy_fecha is not null)
  and (estado <> 'hoy' or (hoy_slot is not null and hoy_fecha is not null))
);

-- 2. Liberar los lugares de las tareas que ya no están pendientes
update public.tasks set hoy_slot = null where estado <> 'hoy' and hoy_slot is not null;

-- 3. El índice único ahora cuenta solo las pendientes de Hoy (máx. 3: slots 1, 2 y 3)
drop index if exists public.tasks_hoy_max3_uniq;
create unique index if not exists tasks_hoy_pendientes_uniq
  on public.tasks (user_id, hoy_fecha, hoy_slot)
  where estado = 'hoy';

-- 4. Al salir de "hoy" (hecha, backlog, esperando, descartada) se libera el lugar solo.
--    Las hechas conservan hoy_fecha para la lista "Hechas hoy".
create or replace function public.liberar_lugar_hoy()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.estado <> 'hoy' then
    new.hoy_slot := null;
    if new.estado <> 'hecha' then
      new.hoy_fecha := null;
    end if;
  end if;
  return new;
end $$;

drop trigger if exists trg_tasks_liberar_lugar on public.tasks;
create trigger trg_tasks_liberar_lugar
  before insert or update of estado, hoy_slot, hoy_fecha on public.tasks
  for each row execute function public.liberar_lugar_hoy();

-- 5. promover_a_hoy: busca lugar libre contando solo las pendientes
create or replace function public.promover_a_hoy(p_task_id uuid)
returns smallint
language plpgsql
set search_path = ''
as $$
declare
  v_user  uuid;
  v_fecha date;
  v_slot  smallint;
begin
  select user_id into v_user from public.tasks where id = p_task_id;
  if v_user is null then
    raise exception 'TAREA_NO_ENCONTRADA';
  end if;

  v_fecha := public.fecha_local(v_user);
  perform pg_advisory_xact_lock(hashtext(v_user::text || v_fecha::text));

  select s into v_slot
  from generate_series(1, 3) s
  where not exists (
    select 1 from public.tasks t
    where t.user_id = v_user and t.hoy_fecha = v_fecha and t.hoy_slot = s and t.estado = 'hoy'
  )
  order by s
  limit 1;

  if v_slot is null then
    raise exception 'HOY_LLENO' using hint = 'Ya tienes 3 pendientes hoy. Termina o pospón una primero.';
  end if;

  update public.tasks
     set estado = 'hoy', hoy_fecha = v_fecha, hoy_slot = v_slot
   where id = p_task_id;

  return v_slot;
end $$;
