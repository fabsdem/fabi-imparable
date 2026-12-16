# FABI IMPARABLE

Proyecto Next.js 16 (App Router, TypeScript, Tailwind 4, componentes shadcn/ui): backend (Etapa 2), dashboard (Etapa 3) con las propuestas 1, 2 y 3, y despliegue (Etapa 4).

**Para ponerla en internet, sigue [DEPLOY.md](DEPLOY.md).** Variables en `.env.example`, configuración del puente en `deploy/`, cron en `supabase/cron.sql` y scripts de prueba en `scripts/`.

## Ver el diseño sin configurar nada (modo demo)

```bash
npm install
NEXT_PUBLIC_DEMO=1 npm run dev
```

Abre http://localhost:3000. Usa datos de ejemplo en memoria: no necesita Supabase, WhatsApp ni OpenAI, y los botones funcionan localmente.

## Etapa 3: dashboard

| Ruta | Qué hay |
|---|---|
| `/` | Captura rápida, Buzón de aprobación, Hoy (máx. 3) con Focus Timer, Esperando respuesta, Backlog colapsable |
| `/ajustes` | WhatsApp (proveedor, instancia, QR), resumen matutino (hora, zona, nombre), tono y firma, interruptores de las propuestas, foco 15/25, proyectos |
| `/login` | Entrada con enlace mágico al correo (Supabase Auth) |

```
components/dashboard/  dashboard, quick-capture, inbox, today, focus, waiting, backlog, low-energy
components/settings/   settings
components/ui/         button, card, badge, input, textarea, label, switch, native-select, sonner (estilo shadcn/ui)
lib/dashboard/         types (DashboardApi), supabase-api (real), demo-api (ejemplo), use-dashboard (estado + Realtime)
proxy.ts               refresca la sesión y manda a /login si no hay sesión (en Next 16 "middleware" se llama "proxy")
```

Detalles TDAH en la interfaz:
- **Hoy** tiene máximo 3 tareas **pendientes** a la vez. Al terminar una, su lugar queda libre y puedes subir otra; las terminadas se ven abajo como "Hechas hoy". "Subir a Hoy" se desactiva con 3 pendientes, y la base de datos también lo impide (migración 0004).
- El **Paso 1** va destacado en verde suave encima de los botones.
- **Focus Timer** de 15 o 25 min: uno a la vez, barra fija arriba, cuenta en la pestaña del navegador, sobrevive a recargas, sonido suave al terminar y suma los minutos a la tarea. Si lo detienes antes, los minutos hechos también cuentan.
- **Modo suave** esconde todo y muestra una sola micro-tarea. Dura hasta el día siguiente.
- **Backlog** cerrado por defecto, filtro por proyecto y de 8 en 8. "Soltar" en lugar de "borrar".
- **Esperando respuesta** ordena por días, con badge ámbar desde el día 3. Si la persona respondió, lo dice y destaca "Cerrar".
- Mensajes sin culpa: nada de "atrasado", "vencido" ni contadores en rojo.
- Se respeta "reducir movimiento" del sistema.

## Propuestas aprobadas (implementadas en la Etapa 3)

1. **Aprobar el Buzón desde WhatsApp.** Los mensajes de prioridad alta llegan a tu chat propio con una letra. Comandos: `ok A` (también `si A`, `enviar A`), `editar A tu texto` y `no A` (también `descartar A`). Si el borrador tiene huecos como `[hora]`, no ofrece `ok` y pide `editar`.
2. **Detectar promesas.** Cuando escribes a alguien "te lo mando mañana", se crea una tarea con fecha y primer paso, y te llega `🤖 Anoté tu promesa a Ana: …`.
3. **Esperando respuesta automático.** Cuando le pides algo a alguien, se crea un seguimiento con recordatorio listo. Si ya había uno abierto con esa persona, se actualiza en lugar de duplicarse.

Las dos últimas usan un 4º prompt (`seguimiento_saliente` en `lib/ai/prompts.json`) que solo se llama con mensajes salientes de 8 letras o más. Ambas se apagan desde Ajustes.

## Revisión del historial (no urgente)

En **Ajustes → Historial**, el botón "Revisar mis últimos 30 días" lee tus chats recientes en WAHA y crea pendientes **no urgentes**: mensajes sin contestar y promesas tuyas van al Backlog, y lo que esperas de otros va a Esperando respuesta. Nada de esto entra a Hoy ni al resumen de la mañana.

- Límites de costo: 30 días, máximo 40 chats, 15 mensajes por chat, sin grupos ni estados, y 1 llamada a `gpt-4o-mini` por chat que tenga texto. Una revisión completa cuesta centavos.
- Anti-duplicados: cada pendiente se guarda con la clave `chat + tipo` (índice único), así que correrla otra vez no repite nada, ni siquiera lo que ya cerraste.
- Requiere que la sesión de WAHA tenga el **store de NOWEB** activado desde que se creó (DEPLOY.md, paso 3A.6). Con Evolution todavía no está disponible.
- Código: `lib/bot/history.ts` (lógica y límites), `lib/bot/history-run.ts`, `app/api/historial/route.ts`, migración `0005_historial.sql`, y el 5º prompt `revision_historial`.

## Contactar a un número (desde una foto o un texto)

Manda a tu chat propio la foto de un letrero con el pie de foto "contáctalo para el local", o escribe "escríbele al 998 123 4567 para el local". También funciona desde la captura rápida del dashboard con el botón de la cámara.

1. `gpt-4o-mini` con visión lee el número y el contexto ("Local en renta en Av. Kabah") y elige la plantilla que encaja (prompt `contacto_nuevo`).
2. El número se normaliza con tu código de país (de tu propio número, o 52 si tu zona horaria es de México) y se verifica en WAHA (`/api/contacts/check-exists`).
3. Si tiene WhatsApp, el primer mensaje queda en el **Buzón** con el ícono de contacto nuevo, y llega a tu chat propio con su letra (`ok B`). **Nunca se envía sin tu OK.** Al enviarlo se crea "Esperando respuesta" con las preguntas en las notas.
4. Si no tiene WhatsApp, se crea la tarea "Llamar a …" con las preguntas anotadas.

Las plantillas (ej. **Local**: disponibilidad, uso de suelo, renta, comisión) se editan en **Ajustes → Contactar**. Una foto sin pie de foto se sigue ignorando. Código: `lib/bot/contact.ts`, migración `0006_contactar.sql`.

## Proyectos desde un mensaje

Reenvía a tu chat propio un mensaje (ej. un cliente que busca local) y escribe **"búscalo"**. Si no quieres búsqueda, escribe **"haz proyecto"**. También sirve en una sola línea: `haz proyecto: busco local de 80 m2 en el centro`, o pegando el mensaje en **Proyectos** en la app.

- `gpt-4o-mini` (prompt `proyecto_desde_mensaje`) arma un **proyecto** con nombre corto, una **ficha** (zona, tamaño, presupuesto, fecha…) y **un solo siguiente paso** de menos de 5 minutos. Si es urgente y cabe, ese paso sube a Hoy. La tarea que la nota reenviada había creado se suelta, para que no quede duplicada.
- **Búsqueda:** usa la herramienta `web_search` de la Responses API de OpenAI con la misma clave, sin cuentas nuevas. Cuesta unos 1 a 2 centavos de dólar por búsqueda. Guarda de 3 a 6 **opciones** numeradas, con enlace, y teléfono solo si aparece publicado.
- **Contactar:** `contacta 1 3` en WhatsApp, o el botón **Preparar mensaje**, prepara el primer mensaje con la plantilla del proyecto en el Buzón. **Nunca se envía sin tu OK.**
- **Estados de cada opción:** por contactar → esperando respuesta (al enviar) → interesa o descartado (a mano). Cuando contestan, la opción se marca "Respondió".
- **Fotos:** una foto de letrero que la IA reconoce como parte de un proyecto activo se suma como opción del proyecto.
- **Código:** `lib/bot/project.ts`, `app/api/proyectos/route.ts`, `components/projects/`, migración `0007_proyectos.sql`.

### Página principal: Musts, Brain Drop, matriz y proyectos
- **Musts de hoy:** máximo 3 pendientes (las hechas liberan su lugar).
- **Brain Drop:** escribe todo, una idea por línea (o mándalo por WhatsApp: 3+ líneas = Brain Drop). La IA lo acomoda en la matriz urgente/importante (prompt `brain_drop`).
- **Matriz:** Urgente e importante · Importante · Urgente, poco importante · Ni urgente ni importante. "↑ Must" sube una tarea; la etiqueta de proyecto se cambia con un toque.
- **Proyectos:** Trabajo · CREX y Personal, por importancia (Alta/Media/Baja con un toque), último movimiento, avance y un solo siguiente paso. Dentro, una tabla: tarea · estado · matriz · fecha.
- **WhatsApp:** `#crex pagar comisión` guarda en ese proyecto; `mover a #casa` mueve la última tarea. El resumen de la mañana avisa si un proyecto de importancia alta lleva 7+ días quieto.
- **Código:** `lib/matrix.ts`, `lib/bot/brain-drop.ts`, `components/dashboard/{brain-drop,matrix,projects-panel}.tsx`, migración `0008_matriz_y_proyectos.sql`.

### Cuentas (clientes) y WhatsApp de la empresa
- **Inicio:** Musts → Brain Drop → **Mis cuentas** (cada cliente con sus proyectos, último movimiento y brokers que no han contestado). Buzón, Esperando respuesta, otros proyectos y la matriz quedan abajo, plegables.
- **Cuenta → proyectos → tareas.** Página `/cuentas/[id]`: proyectos de la cuenta, nuevo proyecto (por nombre o pegando un mensaje) y tareas de la cuenta.
- **Proyecto:** Siguiente paso → **Búsqueda de espacios** (cada opción con su broker, si está disponible, su última respuesta y días esperando) → **Presentación** (solo opciones "Interesa" **y** confirmadas disponibles; "Copiar lista").
- **Disponibilidad:** cuando un broker contesta, la app sugiere sí/no ("Parece decir… Confirmar"); tú confirmas.
- **Dos WhatsApp:** el personal para notas y el bot; el de la empresa (copia del WAHA en Railway) para escribir a brokers y contactos nuevos. Se conecta desde Ajustes pegando la dirección de la copia: la app crea la sesión con historial, webhook `?linea=empresa` y metadata `fabi.linea=empresa` (`app/api/whatsapp/empresa`).
- **WhatsApp:** `#heineken tarea` guarda en la cuenta (o en su único proyecto).
- **Código:** `lib/cuentas.ts`, `components/dashboard/cuentas.tsx`, `components/cuentas/`, `app/cuentas/[id]/`, migración `0009_cuentas.sql`.

## Etapa 2: backend

## Estructura

```
app/api/webhook/whatsapp/route.ts      Recibe Evolution API o WAHA (se detecta solo)
app/api/replies/approve/route.ts       Aprobar, editar, descartar, convertir, recordar
app/api/cron/morning-briefing/route.ts Resumen matutino (lo llama pg_cron cada 5 min)
lib/whatsapp/      Adaptadores: evolution.ts, waha.ts, jid.ts, types.ts
lib/ai/            openai.ts (Whisper + 3 prompts con Structured Outputs) y prompts.json
lib/bot/           process-event.ts (enrutador), notes.ts, inbox.ts, briefing.ts,
                   commands.ts, run-command.ts, send.ts, format.ts, db.ts
supabase/migrations/0001_schema.sql   Esquema de la Etapa 1
supabase/migrations/0002_etapa2.sql   Columnas de la Etapa 2
supabase/migrations/0003_etapa3.sql   Letras del Buzón por WhatsApp e interruptores de Ajustes
supabase/migrations/0004_hechas_liberan_lugar.sql   Las hechas liberan su lugar: máx. 3 pendientes a la vez
supabase/migrations/0005_historial.sql   Revisión del historial: anti-duplicados y registro
supabase/migrations/0006_contactar.sql   Plantillas de preguntas y primeros mensajes a contactos nuevos
supabase/migrations/0007_proyectos.sql   Proyectos desde un mensaje: ficha, opciones y última nota
supabase/migrations/0008_matriz_y_proyectos.sql   Matriz urgente/importante, Trabajo/Personal, importancia y último movimiento
supabase/migrations/0009_cuentas.sql   Cuentas, etapas de proyecto, disponibilidad de opciones y WhatsApp de la empresa
supabase/migrations/0010_empresa_desde_ajustes.sql   Dirección del puente de la empresa guardada desde Ajustes
tests/             112 pruebas (vitest)
app/api/capture/route.ts             Captura rápida desde el dashboard
app/api/whatsapp/qr/route.ts         QR para Ajustes
```

## Cómo correrlo

```bash
npm install
npm test          # pruebas
npm run typecheck # TypeScript
npm run build     # build de Next
```

## Variables de entorno

| Variable | Para qué |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | URL del proyecto Supabase |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Clave pública para el dashboard (RLS protege los datos) |
| `NEXT_PUBLIC_DEMO` | `1` solo para ver el diseño con datos de ejemplo |
| `SUPABASE_SERVICE_ROLE_KEY` | Solo servidor. Webhook, cron y approve |
| `OPENAI_API_KEY` | Whisper y gpt-4o-mini |
| `OPENAI_MODEL` | Opcional, por defecto `gpt-4o-mini` |
| `WHATSAPP_WEBHOOK_SECRET` | Secreto que el puente manda en cada webhook |
| `CRON_SECRET` | Secreto que pg_cron manda como `Bearer` |
| `EVOLUTION_API_URL`, `EVOLUTION_API_KEY` | Si se usa Evolution API |
| `WAHA_API_URL`, `WAHA_API_KEY` | Si se usa WAHA |

## Conectar el puente (resumen; detalle en la Etapa 4)

El webhook acepta el secreto de tres formas: `Authorization: Bearer <secreto>`, cabecera `x-webhook-secret`, o `?secret=` en la URL.

- **Evolution API:** webhook de la instancia a `https://TU-APP/api/webhook/whatsapp`, eventos `MESSAGES_UPSERT` y `CONNECTION_UPDATE`, con `headers: { "Authorization": "Bearer <secreto>" }`. Activar `base64: true` evita una llamada extra para bajar los audios.
- **WAHA:** en la sesión, `webhooks[].url` igual, `events: ["message.any", "session.status"]` (solo `message.any`, que ya incluye los propios) y `customHeaders: [{ "name": "Authorization", "value": "Bearer <secreto>" }]`.
- En `user_settings`: `wa_provider` y `wa_instance_name` (nombre de instancia o sesión). El JID propio se aprende solo del primer evento.

## Cómo funciona el webhook

1. Valida el secreto y normaliza el evento con el adaptador.
2. **Capa 1:** si el texto empieza con `🤖`, se ignora.
3. **Capa 2:** reclama el `message_id` en `processed_messages` de forma atómica; si ya existía, sale.
4. **Capa 3:** cada mensaje que envía el bot (o una respuesta aprobada) registra su id, así su eco cae en la capa 2.
5. Grupos, estados, canales y broadcasts se ignoran.
6. Chat propio: audio → Whisper → ¿comando (`1`, `2`, `3`, `posponer n`, `cambiar`, `lista`)? → si no, IA clasifica y guarda → confirmación `🤖`.
7. Fabi escribiendo a otra persona desde el teléfono: los borradores pendientes de ese chat se archivan.
8. Tercero: marca si tenía un seguimiento abierto → audio → Whisper → IA decide si requiere respuesta y redacta → Buzón.
9. Si algo falla en una nota propia, el bot avisa "No pude procesar esa nota. Reenvíala en un rato" para que no se pierda.

## Decisiones de esta etapa

- **Hoy se arma solo cada mañana:** antes del resumen, lo que quedó en Hoy de días anteriores pasa a hoy sin marcarse como atrasado, y si quedan lugares se suben tareas propias urgentes o que vencen en ≤ 2 días. Nunca más de 3.
- **`posponer n`** devuelve la tarea al backlog y libera el lugar.
- **El modo baja energía** dura solo el día en que se activa.
- **Aprobar** se bloquea si el borrador tiene marcadores como `[hora]`: hay que editarlo antes.
- **Doble clic seguro:** aprobar y descartar reclaman el mensaje de forma atómica; un segundo clic recibe 409.
- **Si la IA del resumen falla** o no cumple las reglas (🤖 al inicio, ≤ 900 caracteres), se envía una plantilla fija equivalente.
- **El dashboard llama a `/api/replies/approve`** con `Authorization: Bearer <access_token>` de la sesión de Supabase.

## Qué falta verificar en un entorno real (Etapa 4)

Los nombres de campos de Evolution API v2 y WAHA salen de su documentación actual, pero cambian entre versiones y engines (sobre todo `@lid`, `remoteJidAlt` y el id que devuelve `sendText` en WAHA). Las pruebas usan payloads de ejemplo; el primer mensaje real confirmará el adaptador elegido.
