-- =====================================================================
-- FABI IMPARABLE · Etapa 1 · Esquema de base de datos para Supabase
-- Ejecutar completo en: Supabase Dashboard > SQL Editor > New query
-- Es idempotente en lo posible (IF NOT EXISTS / OR REPLACE / DROP POLICY IF EXISTS).
--
-- Decisiones clave:
--   * Cada fila pertenece a un usuario (user_id = auth.uid()). La app es
--     personal, pero queda lista para más de una cuenta sin migraciones.
--   * "Hoy" se limita a 3 tareas POR DÍA con un índice único sobre
--     (user_id, hoy_fecha, hoy_slot) y slot ∈ {1,2,3}. La base de datos
--     rechaza una 4ª prioridad aunque falle el frontend o el backend.
--   * El puente de WhatsApp es agnóstico: columna wa_provider
--     ('evolution' | 'waha'), pendiente de decidir.
--   * El backend (webhook, cron) usa la SERVICE ROLE KEY, que salta RLS.
--     El dashboard usa la ANON KEY + sesión, y RLS limita a sus filas.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 0. Tipos enumerados
-- ---------------------------------------------------------------------
do $$ begin
  create type public.task_tipo as enum ('accion_propia', 'seguimiento', 'backlog');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.task_estado as enum ('backlog', 'hoy', 'esperando', 'hecha', 'descartada');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.task_urgencia as enum ('baja', 'media', 'alta');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.task_origen as enum ('whatsapp_nota', 'whatsapp_buzon', 'dashboard');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.inbox_estado as enum ('pendiente', 'enviado', 'descartado', 'convertido', 'ignorado', 'error');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.wa_provider as enum ('evolution', 'waha');
exception when duplicate_object then null; end $$;

-- ---------------------------------------------------------------------
-- 1. Función genérica para updated_at
-- ---------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- ---------------------------------------------------------------------
-- 2. user_settings  (1 fila por usuario)
-- ---------------------------------------------------------------------
create table if not exists public.user_settings (
  user_id                 uuid primary key references auth.users (id) on delete cascade,
  display_name            text,
  timezone                text        not null default 'UTC',           -- ej. 'America/Bogota'; se pide en Ajustes
  morning_briefing_time   time        not null default '07:30',
  briefing_activo         boolean     not null default true,
  ultimo_briefing_fecha   date,                                          -- evita enviar 2 veces el mismo día
  tono_respuestas         text        not null default 'cálido, breve y directo; sin formalidades innecesarias',
  firma                   text,                                          -- opcional, ej. '— Fabi'
  idioma_base             text        not null default 'es',
  modo_baja_energia       boolean     not null default false,
  modo_baja_energia_fecha date,                                          -- se apaga solo al cambiar de día
  focus_minutos_default   smallint    not null default 25 check (focus_minutos_default in (15, 25)),
  -- WhatsApp (agnóstico: Evolution API o WAHA, pendiente de decidir)
  wa_provider             public.wa_provider not null default 'evolution',
  wa_instance_name        text unique,                                   -- instancia (Evolution) o sesión (WAHA)
  wa_own_jid              text,                                          -- ej. '5215512345678@s.whatsapp.net' o '@c.us' en WAHA
  wa_own_lid              text,                                          -- WhatsApp a veces usa '@lid' en el chat propio
  wa_estado               text        not null default 'desconectado'
                            check (wa_estado in ('desconectado', 'esperando_qr', 'conectado')),
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now(),
  constraint user_settings_tz_valida check (now() at time zone timezone is not null)
);

drop trigger if exists trg_user_settings_updated on public.user_settings;
create trigger trg_user_settings_updated
  before update on public.user_settings
  for each row execute function public.set_updated_at();

-- Crea los ajustes automáticamente cuando alguien se registra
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
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------
-- 3. projects
-- ---------------------------------------------------------------------
create table if not exists public.projects (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  nombre      text not null check (char_length(nombre) between 1 and 60),
  color       text not null default '#a1a1aa',                 -- zinc-400, bajo estímulo
  archivado   boolean not null default false,
  orden       integer not null default 0,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create unique index if not exists projects_user_nombre_uniq
  on public.projects (user_id, lower(nombre));
create index if not exists projects_user_activos_idx
  on public.projects (user_id, orden) where archivado = false;

drop trigger if exists trg_projects_updated on public.projects;
create trigger trg_projects_updated
  before update on public.projects
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- 4. incoming_messages  (Buzón de Aprobación: mensajes de terceros)
--    Se crea antes que tasks porque tasks la referencia.
-- ---------------------------------------------------------------------
create table if not exists public.incoming_messages (
  id                  uuid primary key default gen_random_uuid(),
  user_id             uuid not null references auth.users (id) on delete cascade,
  provider            public.wa_provider not null,
  wa_message_id       text not null,
  chat_jid            text not null,                        -- chat al que se responde
  sender_jid          text not null,
  sender_nombre       text,                                 -- pushName / notifyName
  tipo_mensaje        text not null default 'texto' check (tipo_mensaje in ('texto', 'audio', 'otro')),
  texto_original      text,
  transcripcion       text,                                 -- si era audio (whisper-1)
  idioma              text,                                 -- ISO 639-1 detectado por la IA, ej. 'es', 'en', 'pt'
  requiere_respuesta  boolean,
  motivo_ia           text,                                 -- por qué la IA decidió eso (corto)
  borrador            text,                                 -- generado por la IA (1-3 oraciones)
  texto_final         text,                                 -- lo que realmente se envió (aprobado o editado)
  fue_editado         boolean not null default false,
  estado              public.inbox_estado not null default 'pendiente',
  enviado_message_id  text,                                 -- id devuelto por el proveedor al enviar
  enviado_at          timestamptz,
  convertido_task_id  uuid,                                 -- FK agregada después de crear tasks
  error_detalle       text,
  recibido_at         timestamptz not null default now(),   -- timestamp del mensaje en WhatsApp
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  constraint incoming_unico unique (user_id, wa_message_id)
);

create index if not exists incoming_user_pendientes_idx
  on public.incoming_messages (user_id, recibido_at desc) where estado = 'pendiente';
create index if not exists incoming_user_estado_idx
  on public.incoming_messages (user_id, estado, recibido_at desc);
create index if not exists incoming_user_chat_idx
  on public.incoming_messages (user_id, chat_jid, recibido_at desc);

drop trigger if exists trg_incoming_updated on public.incoming_messages;
create trigger trg_incoming_updated
  before update on public.incoming_messages
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- 5. tasks  (Backlog, Hoy, Esperando respuesta)
-- ---------------------------------------------------------------------
create table if not exists public.tasks (
  id                      uuid primary key default gen_random_uuid(),
  user_id                 uuid not null default auth.uid() references auth.users (id) on delete cascade,
  project_id              uuid references public.projects (id) on delete set null,
  tipo                    public.task_tipo not null,
  estado                  public.task_estado not null default 'backlog',
  titulo                  text not null check (char_length(titulo) between 1 and 200),
  primer_paso             text check (char_length(primer_paso) <= 200),    -- paso físico < 5 min
  notas                   text,
  urgencia                public.task_urgencia not null default 'media',
  fecha_limite            date,
  es_micro                boolean not null default false,                  -- apta para "modo baja energía"
  -- Foco diario (máx. 3)
  hoy_fecha               date,
  hoy_slot                smallint check (hoy_slot between 1 and 3),
  -- Seguimiento (depende de terceros)
  contacto_nombre         text,
  contacto_jid            text,
  esperando_desde         timestamptz,
  ultimo_recordatorio_at  timestamptz,
  recordatorios_enviados  integer not null default 0,
  recordatorio_borrador   text,                                            -- mensaje listo para copiar/enviar
  -- Trazabilidad
  origen                  public.task_origen not null default 'dashboard',
  origen_message_id       text,                                            -- wa_message_id de la nota de voz/texto
  incoming_message_id     uuid references public.incoming_messages (id) on delete set null,
  -- Dopamina y métricas suaves (sin castigos)
  focus_minutos_total     integer not null default 0,
  veces_pospuesta         integer not null default 0,
  completada_at           timestamptz,
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now(),

  constraint tasks_hoy_coherente check (
    (hoy_fecha is null) = (hoy_slot is null)
    and (estado <> 'hoy' or hoy_slot is not null)
  ),
  constraint tasks_seguimiento_coherente check (
    estado <> 'esperando' or esperando_desde is not null
  )
);

-- Límite estricto: máximo 3 prioridades por día (incluye las ya hechas ese día).
-- Al "posponer", el backend pone hoy_fecha = null y hoy_slot = null y libera el lugar.
create unique index if not exists tasks_hoy_max3_uniq
  on public.tasks (user_id, hoy_fecha, hoy_slot)
  where hoy_slot is not null and estado in ('hoy', 'hecha');

create index if not exists tasks_user_estado_idx
  on public.tasks (user_id, estado, created_at desc);
create index if not exists tasks_user_project_idx
  on public.tasks (user_id, project_id) where estado = 'backlog';
create index if not exists tasks_user_esperando_idx
  on public.tasks (user_id, esperando_desde) where estado = 'esperando';
create index if not exists tasks_user_micro_idx
  on public.tasks (user_id, urgencia) where es_micro and estado in ('backlog', 'hoy');
create index if not exists tasks_contacto_idx
  on public.tasks (user_id, contacto_jid) where contacto_jid is not null and estado = 'esperando';
create index if not exists tasks_project_fk_idx on public.tasks (project_id);
create index if not exists tasks_incoming_fk_idx on public.tasks (incoming_message_id);

drop trigger if exists trg_tasks_updated on public.tasks;
create trigger trg_tasks_updated
  before update on public.tasks
  for each row execute function public.set_updated_at();

-- FK circular: incoming_messages.convertido_task_id -> tasks.id
do $$ begin
  alter table public.incoming_messages
    add constraint incoming_convertido_task_fk
    foreign key (convertido_task_id) references public.tasks (id) on delete set null;
exception when duplicate_object then null; end $$;
create index if not exists incoming_convertido_fk_idx on public.incoming_messages (convertido_task_id);

-- ---------------------------------------------------------------------
-- 6. processed_messages  (prevención de bucles e idempotencia)
--    El webhook hace:
--      insert ... on conflict do nothing returning message_id;
--    Si no devuelve fila => ya se procesó => responder 200 y salir.
--    Los mensajes que ENVÍA el bot también se registran aquí (direccion =
--    'saliente_bot') para que su eco (fromMe: true) se ignore aunque
--    el proveedor quite el prefijo 🤖.
-- ---------------------------------------------------------------------
create table if not exists public.processed_messages (
  user_id       uuid not null references auth.users (id) on delete cascade,
  message_id    text not null,
  provider      public.wa_provider not null,
  direccion     text not null default 'entrante' check (direccion in ('entrante', 'saliente_bot')),
  resultado     text check (resultado in (
                  'nota', 'comando', 'buzon', 'respuesta_propia',
                  'ignorado_bucle', 'ignorado_filtro', 'enviado', 'error')),
  processed_at  timestamptz not null default now(),
  primary key (user_id, message_id)
);

create index if not exists processed_messages_fecha_idx
  on public.processed_messages (processed_at);

-- ---------------------------------------------------------------------
-- 7. Vista de seguimientos con días sin respuesta
-- ---------------------------------------------------------------------
create or replace view public.v_seguimientos
with (security_invoker = true) as
select
  t.*,
  greatest(0, floor(extract(epoch from (now() - t.esperando_desde)) / 86400))::int as dias_esperando,
  p.nombre as proyecto_nombre
from public.tasks t
left join public.projects p on p.id = t.project_id
where t.estado = 'esperando';

-- ---------------------------------------------------------------------
-- 8. Funciones de negocio
-- ---------------------------------------------------------------------

-- Fecha local del usuario (según su zona horaria)
create or replace function public.fecha_local(p_user_id uuid)
returns date
language sql
stable
set search_path = ''
as $$
  select (now() at time zone coalesce(
            (select s.timezone from public.user_settings s where s.user_id = p_user_id), 'UTC'))::date
$$;

-- Sube una tarea a "Hoy" en el primer lugar libre (1..3).
-- Lanza 'HOY_LLENO' si ya hay 3. Respeta RLS (security invoker).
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

  -- Serializa promociones del mismo usuario para evitar carreras
  perform pg_advisory_xact_lock(hashtext(v_user::text || v_fecha::text));

  select s into v_slot
  from generate_series(1, 3) s
  where not exists (
    select 1 from public.tasks t
    where t.user_id = v_user and t.hoy_fecha = v_fecha and t.hoy_slot = s
      and t.estado in ('hoy', 'hecha')
  )
  order by s
  limit 1;

  if v_slot is null then
    raise exception 'HOY_LLENO' using hint = 'Ya hay 3 prioridades hoy. Pospón o termina una primero.';
  end if;

  update public.tasks
     set estado = 'hoy', hoy_fecha = v_fecha, hoy_slot = v_slot
   where id = p_task_id;

  return v_slot;
end $$;

-- Usuarios a los que les toca el resumen matutino ahora (para el cron).
-- Solo la service role puede llamarla.
create or replace function public.usuarios_para_briefing()
returns table (user_id uuid, fecha_local date)
language sql
stable
security definer
set search_path = ''
as $$
  select s.user_id, (now() at time zone s.timezone)::date
  from public.user_settings s
  where s.briefing_activo
    and s.wa_estado = 'conectado'
    and (now() at time zone s.timezone)::time >= s.morning_briefing_time
    and coalesce(s.ultimo_briefing_fecha, date '1900-01-01') < (now() at time zone s.timezone)::date
$$;

revoke all on function public.usuarios_para_briefing() from public, anon, authenticated;
grant execute on function public.usuarios_para_briefing() to service_role;

-- ---------------------------------------------------------------------
-- 9. Row Level Security
-- ---------------------------------------------------------------------
alter table public.user_settings      enable row level security;
alter table public.projects           enable row level security;
alter table public.tasks              enable row level security;
alter table public.incoming_messages  enable row level security;
alter table public.processed_messages enable row level security;

-- user_settings: leer y editar solo lo propio (la fila la crea el trigger)
drop policy if exists "settings_select_own" on public.user_settings;
create policy "settings_select_own" on public.user_settings
  for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists "settings_update_own" on public.user_settings;
create policy "settings_update_own" on public.user_settings
  for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- projects: CRUD sobre lo propio
drop policy if exists "projects_all_own" on public.projects;
create policy "projects_all_own" on public.projects
  for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- tasks: CRUD sobre lo propio
drop policy if exists "tasks_all_own" on public.tasks;
create policy "tasks_all_own" on public.tasks
  for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- incoming_messages: el webhook (service role) inserta; el usuario ve,
-- edita borradores y cambia estado. No inserta ni borra desde el cliente.
drop policy if exists "incoming_select_own" on public.incoming_messages;
create policy "incoming_select_own" on public.incoming_messages
  for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists "incoming_update_own" on public.incoming_messages;
create policy "incoming_update_own" on public.incoming_messages
  for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- processed_messages: solo lectura propia (depuración). Escribe solo el backend.
drop policy if exists "processed_select_own" on public.processed_messages;
create policy "processed_select_own" on public.processed_messages
  for select to authenticated using (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------
-- 10. Realtime (para que el Buzón y "Hoy" se actualicen solos)
-- ---------------------------------------------------------------------
do $$ begin
  alter publication supabase_realtime add table public.incoming_messages;
exception when duplicate_object or undefined_object then null; end $$;
do $$ begin
  alter publication supabase_realtime add table public.tasks;
exception when duplicate_object or undefined_object then null; end $$;

-- ---------------------------------------------------------------------
-- 11. pg_cron (se activa en la Etapa 4, cuando exista la URL de Vercel)
--     Descomentar y ejecutar después de guardar los secretos en Vault:
--       select vault.create_secret('https://TU-APP.vercel.app', 'app_url');
--       select vault.create_secret('UN_SECRETO_LARGO_ALEATORIO', 'cron_secret');
--     El cron corre cada 5 minutos; el endpoint decide a quién le toca
--     usando usuarios_para_briefing() según la hora local de cada persona.
-- ---------------------------------------------------------------------
-- create extension if not exists pg_cron;
-- create extension if not exists pg_net with schema extensions;
--
-- select cron.schedule(
--   'fabi-morning-briefing',
--   '*/5 * * * *',
--   $cron$
--   select net.http_post(
--     url     := (select decrypted_secret from vault.decrypted_secrets where name = 'app_url')
--                || '/api/cron/morning-briefing',
--     headers := jsonb_build_object(
--                  'Content-Type', 'application/json',
--                  'Authorization', 'Bearer ' ||
--                    (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')),
--     body    := '{}'::jsonb,
--     timeout_milliseconds := 10000
--   );
--   $cron$
-- );
--
-- -- Limpieza diaria: processed_messages de más de 30 días
-- select cron.schedule(
--   'fabi-limpieza-processed',
--   '15 3 * * *',
--   $cron$ delete from public.processed_messages where processed_at < now() - interval '30 days'; $cron$
-- );
