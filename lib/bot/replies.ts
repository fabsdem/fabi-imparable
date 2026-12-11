/** Acciones del Buzón compartidas por el dashboard y por los comandos de WhatsApp. */
import { supabaseAdmin } from '@/lib/supabase/admin';
import type { IncomingMessage, UserCtx } from '@/lib/types';
import { analyzeOutgoingSafe } from './outgoing';
import { sendAsUser } from './send';
import { questionsNote } from './format';

const db = () => supabaseAdmin();

/** Marcadores tipo [hora] que la IA deja para que Fabi complete. */
export const PLACEHOLDER = /\[[^\]]{1,30}\]/;

export type ReplyResult =
  | { ok: true; messageId: string; incoming: IncomingMessage }
  | { ok: false; status: 409 | 502; error: string };

/**
 * Envía una respuesta del Buzón. Reclama el mensaje de forma atómica
 * (pendiente → enviado) para que un doble clic o un "ok A" repetido no envíe dos veces.
 */
export async function sendInboxReply(ctx: UserCtx, incomingId: string, text: string, editado: boolean): Promise<ReplyResult> {
  const { data: claimed } = await db().from('incoming_messages')
    .update({ estado: 'enviado', texto_final: text, fue_editado: editado, codigo_wa: null })
    .eq('id', incomingId).eq('user_id', ctx.userId).eq('estado', 'pendiente')
    .select('*').maybeSingle();
  if (!claimed) return { ok: false, status: 409, error: 'Este mensaje ya no está pendiente.' };

  const msg = claimed as IncomingMessage;
  // Lo que se detecte al responder (promesas, esperas) queda en el mismo WhatsApp del chat
  ctx = { ...ctx, linea: msg.wa_linea ?? 'personal' };
  try {
    const messageId = await sendAsUser(ctx, msg.chat_jid, text, msg.wa_linea ?? 'personal');
    await db().from('incoming_messages')
      .update({ enviado_message_id: messageId, enviado_at: new Date().toISOString(), error_detalle: null })
      .eq('id', incomingId);
    if (msg.tipo_buzon === 'contacto_nuevo') {
      await startContactFollowup(ctx, msg);
      return { ok: true, messageId, incoming: msg };
    }
    // Propuestas 2 y 3: ¿prometió algo o quedó esperando algo?
    await analyzeOutgoingSafe(ctx, {
      chatJid: msg.chat_jid,
      contacto: msg.sender_nombre,
      texto: text,
      ultimoDelContacto: msg.texto_original ?? msg.transcripcion,
    });
    return { ok: true, messageId, incoming: msg };
  } catch (err) {
    await db().from('incoming_messages')
      .update({ estado: 'pendiente', texto_final: null, error_detalle: (err as Error).message })
      .eq('id', incomingId);
    return { ok: false, status: 502, error: 'WhatsApp no aceptó el envío. Intenta de nuevo en un momento.' };
  }
}

/** Primer mensaje a un contacto nuevo ya enviado → "Esperando respuesta" con las preguntas anotadas. */
async function startContactFollowup(ctx: UserCtx, msg: IncomingMessage) {
  try { // el mensaje ya salió: si algo de aquí falla, no se revierte
    let projectId: string | null = null;
    if (msg.project_opcion_id) {
      const { data: o } = await db().from('project_opciones').select('project_id').eq('id', msg.project_opcion_id).maybeSingle();
      projectId = (o?.project_id as string | undefined) ?? null;
    }
    const { data: abierta } = await db().from('tasks').select('id')
      .eq('user_id', ctx.userId).eq('estado', 'esperando').eq('contacto_jid', msg.chat_jid).limit(1);
    let taskId = (abierta?.[0]?.id as string | undefined) ?? null;
    if (!taskId) {
      const nombre = msg.sender_nombre ?? 'el contacto';
      const tema = msg.motivo_ia ? ` sobre ${msg.motivo_ia.charAt(0).toLowerCase()}${msg.motivo_ia.slice(1)}` : '';
      const { data: t, error } = await db().from('tasks').insert({
        user_id: ctx.userId,
        project_id: projectId,
        tipo: 'seguimiento',
        estado: 'esperando',
        titulo: (msg.sugerencia_tarea?.titulo ?? `Esperar respuesta de ${nombre}`).slice(0, 200),
        primer_paso: msg.sugerencia_tarea?.primer_paso ?? 'Abrir el chat y ver si ya respondió',
        notas: [msg.motivo_ia, questionsNote(msg.plantilla_preguntas ?? [])].filter(Boolean).join('\n\n') || null,
        urgencia: 'media',
        contacto_nombre: nombre,
        contacto_jid: msg.chat_jid,
        wa_linea: msg.wa_linea ?? 'personal',
        esperando_desde: new Date().toISOString(),
        recordatorio_borrador: `Hola, te escribí${tema}. ¿Me ayudas con la información cuando puedas? ¡Gracias!`,
        origen: 'contacto_nuevo',
        incoming_message_id: msg.id,
      }).select('id').single();
      if (error) throw error;
      taskId = t.id as string;
    }
    if (msg.project_opcion_id) {
      await db().from('project_opciones').update({ estado: 'esperando', task_id: taskId })
        .eq('id', msg.project_opcion_id).eq('estado', 'por_contactar');
    }
  } catch (err) {
    console.error('[contacto] no se pudo crear el seguimiento', err);
  }
}

export async function discardInbox(ctx: UserCtx, incomingId: string): Promise<boolean> {
  const { data } = await db().from('incoming_messages')
    .update({ estado: 'descartado', codigo_wa: null })
    .eq('id', incomingId).eq('user_id', ctx.userId).eq('estado', 'pendiente')
    .select('id');
  return (data?.length ?? 0) > 0;
}
