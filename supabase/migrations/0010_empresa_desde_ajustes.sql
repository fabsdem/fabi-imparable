-- =====================================================================
-- 0010 · WhatsApp de la empresa desde Ajustes
-- La dirección del segundo puente (WAHA en Railway) se guarda aquí,
-- así ya no hace falta tocar las variables de Vercel.
-- Se puede correr más de una vez.
-- =====================================================================

alter table public.user_settings
  add column if not exists wa_empresa_url text;

-- Solo direcciones públicas de Railway (https://algo.up.railway.app), sin rutas
do $$ begin
  alter table public.user_settings add constraint settings_wa_empresa_url_valida
    check (wa_empresa_url is null or wa_empresa_url ~ '^https://[a-z0-9-]+\.up\.railway\.app$');
exception when duplicate_object then null; end $$;
