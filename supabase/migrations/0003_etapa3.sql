-- FABI IMPARABLE · Etapa 3 · Propuestas 1, 2 y 3 + ajustes del dashboard
-- Ejecutar DESPUÉS de 0002_etapa2.sql. Es idempotente.

-- Origen nuevo: tareas detectadas en mensajes que Fabi envía
alter type public.task_origen add value if not exists 'whatsapp_saliente';

-- Propuesta 1: aprobar el Buzón desde WhatsApp con una letra (ok A · editar A · no A)
alter table public.incoming_messages
  add column if not exists codigo_wa text check (codigo_wa ~ '^[A-Z]$'),
  add column if not exists aviso_wa_at timestamptz;

-- Una letra no se repite entre los pendientes de una misma usuaria
create unique index if not exists incoming_codigo_wa_uniq
  on public.incoming_messages (user_id, codigo_wa)
  where estado = 'pendiente' and codigo_wa is not null;

-- Interruptores en Ajustes
alter table public.user_settings
  add column if not exists aprobar_por_whatsapp boolean not null default true,
  add column if not exists detectar_promesas boolean not null default true;

-- Seguimientos: con quién se habló (para no duplicar esperas abiertas)
create index if not exists tasks_user_contacto_abierto_idx
  on public.tasks (user_id, contacto_jid, estado);
