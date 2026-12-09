-- =====================================================================
-- FABI IMPARABLE · Etapa 4 · Cron del resumen matutino
-- Ejecutar en Supabase > SQL Editor DESPUÉS de desplegar en Vercel.
-- Reemplaza los 2 valores marcados con <<< >>> antes de ejecutar.
-- =====================================================================

-- 1. Extensiones (también se pueden activar en Database > Extensions)
create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

-- 2. Secretos en Vault (valor primero, nombre después)
--    Si te equivocas, bórralos en Project Settings > Vault y vuelve a crearlos.
select vault.create_secret('https://<<<TU-APP>>>.vercel.app', 'app_url');
select vault.create_secret('<<<EL MISMO CRON_SECRET DE VERCEL>>>', 'cron_secret');

-- 3. Cada 5 minutos: la app decide a quién le toca según su hora y zona horaria
select cron.unschedule('fabi-morning-briefing')
where exists (select 1 from cron.job where jobname = 'fabi-morning-briefing');

select cron.schedule(
  'fabi-morning-briefing',
  '*/5 * * * *',
  $cron$
  select net.http_post(
    url     := (select decrypted_secret from vault.decrypted_secrets where name = 'app_url')
               || '/api/cron/morning-briefing',
    headers := jsonb_build_object(
                 'Content-Type', 'application/json',
                 'Authorization', 'Bearer ' ||
                   (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')),
    body    := '{}'::jsonb,
    timeout_milliseconds := 10000
  );
  $cron$
);

-- 4. Limpieza diaria de processed_messages (más de 30 días)
select cron.unschedule('fabi-limpieza-processed')
where exists (select 1 from cron.job where jobname = 'fabi-limpieza-processed');

select cron.schedule(
  'fabi-limpieza-processed',
  '15 3 * * *',
  $cron$ delete from public.processed_messages where processed_at < now() - interval '30 days'; $cron$
);

-- 5. Comprobar (después de unos minutos):
--   select jobname, schedule, active from cron.job;
--   select status, return_message, start_time from cron.job_run_details order by start_time desc limit 5;
--   select status_code, content from net._http_response order by created desc limit 5;
