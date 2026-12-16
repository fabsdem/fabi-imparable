# FABI IMPARABLE · Etapa 4 · Guía de despliegue

Esta guía pone la app en internet en unos 60 a 90 minutos. Cada paso dice **qué hacer**, **qué copiar** y **cómo saber que salió bien**. Hazla en orden: cada paso usa datos del anterior.

> 💡 Ten abierta una nota (fuera de GitHub) para ir pegando las claves. Al final la necesitas para Vercel.

## Mapa

```
WhatsApp ──► Puente (WAHA o Evolution en Railway) ──webhook──► App Next.js (Vercel) ──► Supabase (datos + cron)
                         ▲                                          │                     │
                         └────────────── envía respuestas 🤖 ◄───────┘ ◄── pg_cron cada 5 min
```

| Pieza | Dónde | Costo aproximado* |
|---|---|---|
| Base de datos, login, cron | Supabase | Plan Free alcanza para una persona |
| App (dashboard y API) | Vercel | Plan Hobby (uso personal) |
| Puente WhatsApp | Railway | Pago por uso; un solo contenedor liviano |
| IA | OpenAI | Centavos al día con `gpt-4o-mini` y notas de voz cortas |

\*Revisa los precios vigentes de cada servicio; cambian seguido.

## Qué puente elegir

| | **WAHA** (recomendado) | Evolution API |
|---|---|---|
| Servicios en Railway | 1 contenedor + 1 volumen | 3 (API + PostgreSQL + Redis) |
| Configurar el webhook | Con variables de entorno | Con una llamada a la API |
| Audios | La app los baja de una URL de WAHA | Llegan dentro del webhook (base64) |
| Licencia | Gratis (Core incluye lo que antes era Plus) | Gratis, open source |

Recomiendo **WAHA con el motor NOWEB**: es una sola pieza, gasta menos memoria y se configura sin llamadas a la API. La app funciona igual con los dos. Si cambias de opinión después, solo cambian las variables y el ajuste "Proveedor".

> ⚠️ WAHA y Evolution usan WhatsApp Web, no la API oficial de Meta. Para uso personal funciona bien, pero no lo uses para envíos masivos: WhatsApp puede bloquear números que se comportan como bots de spam.

---

## Paso 0 · Cuentas y código

1. Crea cuentas en [Supabase](https://supabase.com), [Vercel](https://vercel.com), [Railway](https://railway.com) y [OpenAI Platform](https://platform.openai.com) (con saldo cargado).
2. Sube el código a un **repositorio privado** de GitHub (Vercel despliega desde ahí):
   - Descomprime `fabi-imparable-etapa-4.zip`.
   - En GitHub: New repository → privado → sin README. Sigue las instrucciones para subir una carpeta existente.
3. Genera 2 secretos largos (en una terminal, o en cualquier generador de contraseñas de 64 caracteres):
   ```bash
   openssl rand -hex 32   # → WHATSAPP_WEBHOOK_SECRET
   openssl rand -hex 32   # → CRON_SECRET
   ```

✅ **Listo si:** tienes el repo privado con las carpetas `app/`, `lib/`, `supabase/` y 2 secretos anotados.

---

## Paso 1 · Supabase (base de datos y login)

1. **New project.** Elige la región más cercana a ti y anota la contraseña de la base.
2. **SQL Editor → New query.** Pega y ejecuta, **en este orden**, cada archivo completo:
   1. `supabase/migrations/0001_schema.sql`
   2. `supabase/migrations/0002_etapa2.sql`
   3. `supabase/migrations/0003_etapa3.sql`
   4. `supabase/migrations/0004_hechas_liberan_lugar.sql` (las tareas hechas liberan su lugar en Hoy)
   5. `supabase/migrations/0005_historial.sql` (revisión del historial de WhatsApp)
   6. `supabase/migrations/0006_contactar.sql` (contactar a un número desde una foto, con plantillas de preguntas)
   7. `supabase/migrations/0007_proyectos.sql` (proyectos desde un mensaje, con búsqueda de opciones)
   8. `supabase/migrations/0008_matriz_y_proyectos.sql` (página principal: matriz urgente/importante y proyectos Trabajo/Personal)
   9. `supabase/migrations/0009_cuentas.sql` (cuentas/clientes, búsqueda de espacios con estatus de brokers, presentación y WhatsApp de la empresa)
   10. `supabase/migrations/0010_empresa_desde_ajustes.sql` (conectar el WhatsApp de la empresa desde Ajustes)

   > Si ya corriste algunas, sigue desde la que te falta. No hay que repetir nada.

   Cada uno debe terminar en "Success". Los avisos (`NOTICE`) son normales. Si alguno falla, no sigas con el siguiente: copia el error y pásamelo.
3. **Project Settings → API** (o **API Keys**). Anota:
   - Project URL → `NEXT_PUBLIC_SUPABASE_URL`
   - Clave `anon` / `publishable` → `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - Clave `service_role` / `secret` → `SUPABASE_SERVICE_ROLE_KEY` (🔒 nunca la compartas ni la pegues en el navegador)
4. **Authentication → Sign In / Providers → Email:** déjalo activado (la app entra con enlace mágico, sin contraseña).

✅ **Listo si:** en **Table Editor** ves `projects`, `tasks`, `incoming_messages`, `processed_messages` y `user_settings`, todas con el candado de RLS activo.

---

## Paso 2 · OpenAI

1. platform.openai.com → **API keys → Create new secret key.** Anota → `OPENAI_API_KEY`.
2. **Limits:** pon un tope de gasto mensual bajo (ej. 5 USD). Te avisa antes de cualquier sorpresa.

---

## Paso 3A · Puente con WAHA en Railway (recomendado)

1. Railway → **New Project → Deploy a Docker Image** → `devlikeapro/waha`.
2. En el servicio → **Settings → Networking → Generate Domain.** Anota la URL, ej. `https://waha-production-xxxx.up.railway.app`.
3. **Settings → Volumes → Add volume** con mount path `/local`. Esto guarda la sesión: sin volumen tendrías que escanear el QR después de cada reinicio.
4. **Variables:** pega el contenido de `deploy/waha.env.example` (Raw Editor) y completa:
   - `WAHA_API_KEY`: genera otro `openssl rand -hex 32`. Anota → también será `WAHA_API_KEY` en Vercel.
   - `WAHA_DASHBOARD_PASSWORD`: una contraseña tuya.
   - `WAHA_BASE_URL`: la URL del punto 2.
   - `WHATSAPP_HOOK_URL` y `WHATSAPP_HOOK_CUSTOM_HEADERS`: **déjalos para el Paso 5**, todavía no tienes la URL de Vercel.
   - **No** agregues `WHATSAPP_START_SESSION` (la sesión se crea en el punto 6).
5. Espera el despliegue y abre `https://TU-WAHA/dashboard` (usuario y contraseña del punto 4).
6. **Crea la sesión con historial** (importante, solo se puede hacer al crearla): **Start new session** →
   - Nombre: `default`
   - Engine: **NOWEB**
   - **Store → enabled: sí**, **full sync: no** (guarda unos 3 meses de chats)

   Todavía no escanees el QR: eso es en el Paso 5, cuando el webhook ya apunte a la app.

   > Sin el store, la app funciona igual para mensajes nuevos, pero el botón "Revisar mis últimos 30 días" no podrá leer tus chats. Si ya escaneaste el QR sin store: en el panel de WAHA cierra sesión (Logout), borra la sesión, créala de nuevo con store y vuelve a escanear.

Anota para Vercel: `WAHA_API_URL` = URL del punto 2, `WAHA_API_KEY`. Nombre de la sesión: `default`.

> **Render en vez de Railway:** funciona igual (Web Service → imagen Docker, disco persistente en `/local`), pero usa un plan pago: el plan gratis apaga el servicio cuando no recibe tráfico y se perderían mensajes.

### 3A.bis · Segundo número (WhatsApp de la empresa), opcional

WAHA gratis solo maneja **un** número por servicio, así que el de la empresa necesita una **copia** del puente. Se hace una sola vez:

1. Railway → abre tu proyecto → clic derecho (o los 3 puntitos) sobre el servicio de WAHA → **Duplicate**. La copia trae las mismas variables y un volumen nuevo vacío (así no pisa tu WhatsApp personal). Dale **Deploy** si te lo pide.
2. En la copia → **Settings → Networking → Generate Domain** (puerto 3000). Copia esa dirección.
3. En la app: **Ajustes → WhatsApp de la empresa** → pega la dirección → **Conectar** → escanea el QR desde el WhatsApp de la empresa (Dispositivos vinculados → Vincular un dispositivo).

La app crea sola la sesión `default` con historial, su webhook (`?linea=empresa`) y una marca para reconocer que es la empresa. No hay que tocar Vercel ni el panel de WAHA.
Con esto, los mensajes a brokers y contactos nuevos salen por el número de la empresa; tus notas y el bot siguen en el personal.

> Opcional y más antiguo: en vez de pegar la dirección en Ajustes, puedes poner `WAHA_EMPRESA_API_URL` en Vercel. Si la copia usa otra clave, pon también `WAHA_EMPRESA_API_KEY`.

## Paso 3B · Puente con Evolution API en Railway (alternativa)

1. Railway → **New Project → Template** → busca **"Evolution API" by evoapicloud** (crea API + PostgreSQL + Redis).
2. Genera dominio público para el servicio de la API y revisa que las variables coincidan con `deploy/evolution.env.example`. Anota `SERVER_URL` y `AUTHENTICATION_API_KEY`.
3. Crea la instancia (reemplaza los valores en MAYÚSCULAS; el webhook se completa en el Paso 5):
   ```bash
   curl -X POST "$SERVER_URL/instance/create" \
     -H "apikey: $AUTHENTICATION_API_KEY" -H "Content-Type: application/json" \
     -d '{"instanceName":"fabi","integration":"WHATSAPP-BAILEYS","qrcode":true}'
   ```

Anota para Vercel: `EVOLUTION_API_URL` = `SERVER_URL`, `EVOLUTION_API_KEY` = `AUTHENTICATION_API_KEY`. Nombre de la instancia: `fabi`.

---

## Paso 4 · App en Vercel

1. Vercel → **Add New → Project → Import** tu repositorio privado. Framework: Next.js (lo detecta solo).
2. **Environment Variables:** pega las de `.env.example` con tus valores. Para WAHA llena `WAHA_API_URL` y `WAHA_API_KEY` y deja vacías las de Evolution (o al revés). **No** pongas `NEXT_PUBLIC_DEMO`.
3. **Deploy.** Anota la URL final, ej. `https://fabi-imparable.vercel.app`.
4. De vuelta en **Supabase → Authentication → URL Configuration:**
   - Site URL: `https://TU-APP.vercel.app`
   - Redirect URLs: `https://TU-APP.vercel.app/auth/callback`
5. Prueba rápida desde una terminal (no toca datos):
   ```bash
   scripts/probar-webhook.sh https://TU-APP.vercel.app "$WHATSAPP_WEBHOOK_SECRET" ping
   ```

✅ **Listo si** responde `{"ok":true,"resultado":"sin_usuario"}` y `HTTP 200`. Un `401` indica que el secreto no coincide con el de Vercel, y un `500` que falta una variable de Supabase (revisa Vercel → Logs).

---

## Paso 5 · Conectar WhatsApp

1. **Webhook del puente → app**
   - **WAHA:** en Railway agrega estas variables y redepliega:
     ```
     WHATSAPP_HOOK_URL=https://TU-APP.vercel.app/api/webhook/whatsapp
     WHATSAPP_HOOK_CUSTOM_HEADERS=Authorization:Bearer TU_WHATSAPP_WEBHOOK_SECRET
     ```
   - **Evolution:**
     ```bash
     curl -X POST "$SERVER_URL/webhook/set/fabi" \
       -H "apikey: $AUTHENTICATION_API_KEY" -H "Content-Type: application/json" \
       -d '{"webhook":{"enabled":true,"url":"https://TU-APP.vercel.app/api/webhook/whatsapp","byEvents":false,"base64":true,
            "headers":{"Authorization":"Bearer TU_WHATSAPP_WEBHOOK_SECRET"},
            "events":["MESSAGES_UPSERT","CONNECTION_UPDATE","QRCODE_UPDATED"]}}'
     ```
2. Abre `https://TU-APP.vercel.app` → pon tu correo → abre el enlace mágico **en el mismo dispositivo**.
3. **Ajustes → WhatsApp:** Proveedor (`WAHA` o `Evolution API`) y nombre (`default` o `fabi`) → **Guardar cambios**.
4. **Ajustes → Zona horaria** (se propone la de tu navegador) y **hora del resumen** → **Guardar cambios**.
5. **Mostrar QR** (en Ajustes de la app o en el panel de WAHA, sesión `default`) → en tu teléfono: WhatsApp → Dispositivos vinculados → Vincular un dispositivo → escanea.
6. Recarga Ajustes: el estado pasa a **Conectado**.

✅ **Listo si** el estado dice "Conectado". La app aprende sola tu número con el primer evento.

---

## Paso 6 · Cron del resumen matutino

1. Supabase → SQL Editor → pega `supabase/cron.sql`.
2. Reemplaza `<<<TU-APP>>>` y `<<<EL MISMO CRON_SECRET DE VERCEL>>>` y ejecuta.
3. Espera 5 minutos y ejecuta las consultas del final del archivo: `cron.job_run_details` debe mostrar `succeeded` y `net._http_response` código `200`.

Para probarlo ya, sin esperar a mañana: pon en Ajustes una hora que ya pasó, y luego:
```sql
update public.user_settings set ultimo_briefing_fecha = null;
```
```bash
scripts/probar-cron.sh https://TU-APP.vercel.app "$CRON_SECRET"
```
Debe llegarte a WhatsApp un mensaje que empieza con 🤖.

---

## Paso 7 · Cerrar la puerta 🔒

La app es solo tuya. Ya con tu cuenta creada:

**Supabase → Authentication → Sign In / Providers → desactiva "Allow new users to sign up".**

Sin esto, cualquiera con la URL podría registrarse. No vería tus datos (RLS lo impide), pero sí podría gastar tu saldo de OpenAI con la captura rápida.

---

## Paso 8 · Pruebas de humo (10 minutos)

Hazlas en orden. Después de cada una, revisa también **Supabase → Table Editor → processed_messages** (la columna `resultado`).

| # | Haz esto | Debe pasar |
|---|---|---|
| 1 | Escríbete en "Mis Notas": `mañana pagar el internet` | Llega `🤖 Guardado en …` con un Paso 1. Aparece en el dashboard. |
| 2 | Mándate una **nota de voz** corta con una tarea | Igual que la 1, transcrita. |
| 3 | Escribe `lista` | Llega tu Top 3. |
| 4 | Escribe `1` | `🤖 ✓ …` y la tarea 1 queda tachada en el dashboard. |
| 5 | Desde otro teléfono, escríbete: `¿me confirmas la reunión de mañana a las 10?` | Aparece una tarjeta en el Buzón. Si la IA la marca urgente, te llega con una letra (`ok A`). |
| 6 | Aprueba desde el dashboard **o** responde `ok A` | La otra persona recibe la respuesta, **sin** 🤖. |
| 7 | Desde tu teléfono escríbele a alguien: `te mando el contrato el viernes` | `🤖 Anoté tu promesa …` |
| 8 | Espera unos minutos a que WhatsApp sincronice. Luego, en **Ajustes → Historial**, toca **Revisar mis últimos 30 días** | Aparecen pendientes "del historial" en Backlog o Esperando respuesta, todos no urgentes. Si la corres otra vez, no se repiten. |
| 9 | Revisa `processed_messages` | Cada `message_id` aparece **una sola vez**. Lo que envió el bot tiene `direccion = saliente_bot`, y ningún mensaje 🤖 aparece como `nota`. No llegan respuestas en cadena. |

Si en la prueba 9 vieras mensajes 🤖 repitiéndose, **apaga el webhook** (borra `WHATSAPP_HOOK_URL` en Railway o pon `"enabled":false` en Evolution) y pásame los últimos 20 registros de `processed_messages`.

---

## Problemas comunes

| Síntoma | Causa probable | Qué hacer |
|---|---|---|
| El webhook devuelve `sin_usuario` con mensajes reales | El nombre de instancia o el proveedor en Ajustes no coinciden con el puente | Debe ser idéntico: `default` (WAHA) o `fabi` (Evolution). |
| Tus notas se tratan como mensajes de terceros | WhatsApp usa un ID `@lid` para tu chat propio | Mira `chat_jid` en `incoming_messages` y pégalo en `user_settings.wa_own_lid`. |
| Las notas de voz fallan ("No pude procesar esa nota") | WAHA: `WAHA_BASE_URL` vacío o sin volumen. Evolution: `base64` desactivado | Revisa esas variables y los logs de Vercel. |
| El enlace mágico lleva a localhost | Faltó el Paso 4.4 | Corrige Site URL y Redirect URLs en Supabase. |
| El QR no aparece | La app no llega al puente | Revisa `WAHA_API_URL`/`WAHA_API_KEY` (o las de Evolution) en Vercel y que el servicio esté corriendo. |
| El resumen no llega | Cron sin secreto correcto, hora futura o WhatsApp desconectado | Paso 6.3. `usuarios_para_briefing()` solo incluye cuentas con WhatsApp **Conectado**. |
| Después de redeplegar el puente hay que escanear otra vez | Falta el volumen persistente | Paso 3A.3. |
| "Revisar mis últimos 30 días" dice que no pudo leer los chats | La sesión de WAHA se creó sin store | Paso 3A.6: recrear la sesión con store y volver a escanear. |

## Variables: resumen

| Variable | Dónde se obtiene | Va en |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase → API | Vercel |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase → API (anon / publishable) | Vercel |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase → API (service_role / secret) | Vercel 🔒 |
| `OPENAI_API_KEY` | OpenAI → API keys | Vercel 🔒 |
| `WHATSAPP_WEBHOOK_SECRET` | Lo generas tú | Vercel **y** el puente (cabecera Authorization) |
| `CRON_SECRET` | Lo generas tú | Vercel **y** Vault de Supabase |
| `WAHA_API_URL` / `WAHA_API_KEY` | Railway (WAHA) | Vercel **y** Railway |
| `WAHA_EMPRESA_API_URL` / `WAHA_EMPRESA_API_KEY` (opcional) | Railway (2º WAHA, número de la empresa) | Vercel |
| `EVOLUTION_API_URL` / `EVOLUTION_API_KEY` | Railway (Evolution) | Vercel |
