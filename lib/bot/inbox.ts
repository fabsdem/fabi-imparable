import { guessDisponible } from '@/lib/cuentas';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { draftReply } from '@/lib/ai/openai';
import type { WaMessageEvent } from '@/lib/whatsapp';
import type { UserCtx } from '@/lib/types';
import { PLACEHOLDER } from './replies';
import { sendBot } from './send';

const db = () => supabaseAdmin();

/** Si el contacto tiene un seguimiento abierto, se marca que respondió (Fabi decide si cerrarlo). */
export async function markFollowupReplied(ctx: UserCtx, ev: WaMessageEvent): Promise<number> {
  const jids = [ev.chatId, ev.chatAltId].filter(Boolean) as string[];
  const { data, error } = await db().from('tasks')
    .update({ contacto_respondio_at: new Date().toISOString() })
    .eq('user_id', ctx.userId).eq('estado', 'esperando').in('contacto_jid', jids)
    .select('id');
  if (error) throw error;
  // Si era un espacio de un proyecto, queda marcado como "respondió"
  await db().from('project_opciones').update({ respondio_at: new Date().toISOString() })
    .eq('user_id', ctx.userId).in('chat_jid', jids).is('respondio_at', null);
  // Y se guarda lo que contestó el broker, con lo que parece decir de la disponibilidad (ella lo confirma)
  if (ev.text) {
    await db().from('project_opciones')
      .update({ ultima_respuesta: ev.text.slice(0, 500), disponible_sugerido: guessDisponible(ev.text) })
      .eq('user_id', ctx.userId).in('chat_jid', jids).eq('disponible', 'sin_confirmar');
  }
  return data?.length ?? 0;
}

/** Fabi respondió a mano desde el teléfono: los borradores pendientes de ese chat ya no sirven. */
export async function markChatAnsweredManually(ctx: UserCtx, chatId: string): Promise<void> {
  await db().from('incoming_messages')
    .update({ estado: 'ignorado', motivo_ia: 'Respondiste desde el teléfono', codigo_wa: null })
    .eq('user_id', ctx.userId).eq('chat_jid', chatId).eq('estado', 'pendiente');
}

async function chatHistory(ctx: UserCtx, chatId: string) {
  const { data } = await db().from('incoming_messages')
    .select('texto_original, transcripcion, texto_final, estado')
    .eq('user_id', ctx.userId).eq('chat_jid', chatId)
    .order('recibido_at', { ascending: false }).limit(4);
  const hist: { de: 'ella' | 'remitente'; texto: string }[] = [];
  for (const m of (data ?? []).reverse()) {
    const t = m.texto_original ?? m.transcripcion;
    if (t) hist.push({ de: 'remitente', texto: t });
    if (m.estado === 'enviado' && m.texto_final) hist.push({ de: 'ella', texto: m.texto_final });
  }
  return hist.slice(-6);
}

/** Flujo 2: mensaje de tercero → ¿requiere respuesta? → borrador → Buzón. */
export async function handleIncoming(
  ctx: UserCtx, ev: WaMessageEvent, texto: string, transcripcion: string | null,
): Promise<'pendiente' | 'ignorado'> {
  const d = await draftReply({
    remitente: ev.senderName ?? null,
    mensaje: texto,
    historial: await chatHistory(ctx, ev.chatId),
    tono: ctx.settings.tono_respuestas,
    firma: ctx.settings.firma,
    fecha_hoy: ctx.today,
    zona_horaria: ctx.settings.timezone,
  });

  const estado = d.requiere_respuesta && d.borrador ? 'pendiente' : 'ignorado';
  const { data: rows, error } = await db().from('incoming_messages').upsert({
    user_id: ctx.userId,
    provider: ev.provider,
    wa_message_id: ev.messageId,
    chat_jid: ev.chatId,
    sender_jid: ev.chatAltId ?? ev.chatId,
    sender_nombre: ev.senderName ?? null,
    tipo_mensaje: ev.kind === 'audio' ? 'audio' : ev.kind === 'text' ? 'texto' : 'otro',
    texto_original: ev.kind === 'audio' ? null : texto,
    transcripcion,
    idioma: d.idioma,
    requiere_respuesta: d.requiere_respuesta,
    motivo_ia: d.motivo,
    borrador: d.borrador,
    estado,
    prioridad: d.prioridad_buzon,
    sugerencia_tarea: d.sugerir_tarea,
    recibido_at: ev.timestamp.toISOString(),
    wa_linea: ctx.linea ?? 'personal',
  }, { onConflict: 'user_id,wa_message_id', ignoreDuplicates: true }).select('id');
  if (error) throw error;

  // Propuesta 1: lo urgente llega a tu chat propio para aprobarlo con una letra
  const id = rows?.[0]?.id as string | undefined;
  if (id && estado === 'pendiente' && d.prioridad_buzon === 'alta' && ctx.settings.aprobar_por_whatsapp) {
    await sendInboxCard(ctx, id, ev.senderName ?? null, texto, d.borrador!);
  }
  return estado;
}

const LETRAS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');

/** Asigna la primera letra libre entre los pendientes (el índice único evita repetidas). */
export async function assignCode(ctx: UserCtx, incomingId: string): Promise<string | null> {
  for (let intento = 0; intento < 3; intento++) {
    const { data } = await db().from('incoming_messages').select('codigo_wa')
      .eq('user_id', ctx.userId).eq('estado', 'pendiente').not('codigo_wa', 'is', null);
    const usadas = new Set((data ?? []).map((r) => r.codigo_wa));
    const libre = LETRAS.find((l) => !usadas.has(l));
    if (!libre) return null;
    const { error } = await db().from('incoming_messages')
      .update({ codigo_wa: libre, aviso_wa_at: new Date().toISOString() })
      .eq('id', incomingId).eq('estado', 'pendiente');
    if (!error) return libre;
    if (error.code !== '23505') throw error; // 23505 = otra petición tomó la letra; reintenta
  }
  return null;
}

export function inboxCardText(code: string, remitente: string | null, original: string, borrador: string): string {
  const recorte = original.length > 160 ? `${original.slice(0, 157)}…` : original;
  const lines = [
    `📥 *${remitente ?? 'Mensaje nuevo'}*: "${recorte}"`,
    `✍️ ${code}: "${borrador}"`,
    PLACEHOLDER.test(borrador)
      ? `Tiene huecos por completar. Responde: editar ${code} tu texto · no ${code}`
      : `Responde: ok ${code} · editar ${code} tu texto · no ${code}`,
  ];
  return lines.join('\n');
}

async function sendInboxCard(ctx: UserCtx, incomingId: string, remitente: string | null, original: string, borrador: string) {
  try {
    const code = await assignCode(ctx, incomingId);
    if (code) await sendBot(ctx, inboxCardText(code, remitente, original, borrador));
  } catch (err) {
    console.error('[inbox] no se pudo enviar la tarjeta a WhatsApp', err); // el dashboard sigue mostrándolo
  }
}
