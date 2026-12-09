#!/usr/bin/env bash
# Llama al resumen matutino a mano (igual que pg_cron).
# Uso: scripts/probar-cron.sh <URL_APP> <CRON_SECRET>
# Solo envía si ya pasó tu hora del resumen y hoy no se ha enviado.
# Para repetir la prueba el mismo día, en Supabase > SQL Editor:
#   update public.user_settings set ultimo_briefing_fecha = null;
set -euo pipefail
URL="${1:?Falta la URL de la app}"
SECRET="${2:?Falta el CRON_SECRET}"
curl -sS -X POST "$URL/api/cron/morning-briefing" -H "Authorization: Bearer $SECRET" -w '\nHTTP %{http_code}\n'
