#!/usr/bin/env bash
# Prueba el webhook desplegado SIN usar WhatsApp.
#
# Uso:
#   scripts/probar-webhook.sh <URL_APP> <WHATSAPP_WEBHOOK_SECRET> ping
#       Solo verifica que la app responde y que el secreto es correcto.
#       No toca datos. Espera: {"ok":true,"resultado":"sin_usuario"}
#
#   scripts/probar-webhook.sh <URL_APP> <SECRETO> nota <waha|evolution> <INSTANCIA> <TU_NUMERO> "texto"
#       Simula una nota que te mandas a ti misma. Usa la IA de verdad y
#       el bot intentará responderte por WhatsApp con 🤖.
#       TU_NUMERO con código de país, sin +: ej. 573001234567
#
# Ejemplos:
#   scripts/probar-webhook.sh https://fabi.vercel.app "$SECRETO" ping
#   scripts/probar-webhook.sh https://fabi.vercel.app "$SECRETO" nota waha default 573001234567 "mañana pagar el internet"
set -euo pipefail

URL="${1:?Falta la URL de la app}"
SECRET="${2:?Falta el secreto del webhook}"
MODO="${3:-ping}"
ID="prueba-$(date +%s)"

post() {
  curl -sS -X POST "$URL/api/webhook/whatsapp" \
    -H "Content-Type: application/json" \
    -H "Authorization: Bearer $SECRET" \
    --data-binary @- -w '\nHTTP %{http_code}\n'
}

if [[ "$MODO" == "ping" ]]; then
  printf '%s' '{"event":"message.any","session":"__instancia_que_no_existe__","payload":{"id":"'"$ID"'","from":"1@c.us","to":"1@c.us","fromMe":true,"body":"ping"}}' | post
  exit 0
fi

PROV="${4:?Falta el proveedor: waha o evolution}"
INST="${5:?Falta el nombre de la instancia o sesión}"
NUM="${6:?Falta tu número}"
TEXTO="${7:?Falta el texto de la nota}"
# Escapa comillas y barras para JSON
TEXTO_JSON=$(printf '%s' "$TEXTO" | python3 -c 'import json,sys; print(json.dumps(sys.stdin.read()))')

if [[ "$PROV" == "waha" ]]; then
  printf '%s' '{"event":"message.any","session":"'"$INST"'","me":{"id":"'"$NUM"'@c.us"},"payload":{"id":"'"$ID"'","timestamp":'"$(date +%s)"',"from":"'"$NUM"'@c.us","to":"'"$NUM"'@c.us","fromMe":true,"body":'"$TEXTO_JSON"',"hasMedia":false}}' | post
else
  printf '%s' '{"event":"messages.upsert","instance":"'"$INST"'","sender":"'"$NUM"'@s.whatsapp.net","data":{"key":{"remoteJid":"'"$NUM"'@s.whatsapp.net","fromMe":true,"id":"'"$ID"'"},"message":{"conversation":'"$TEXTO_JSON"'},"messageTimestamp":'"$(date +%s)"'}}' | post
fi
