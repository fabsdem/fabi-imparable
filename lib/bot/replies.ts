/** Acciones del Buzón compartidas por el dashboard y por los comandos de WhatsApp. */
import { supabaseAdmin } from '@/lib/supabase/admin';
import type { IncomingMessage, UserCtx } from '@/lib/types';
import { analyzeOutgoingSafe } from './outgoing';
import { sendAsUser } from './send';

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
  try {
    const messageId = await sendAsUser(ctx, msg.chat_jid, text);
    await db().from('incoming_messages')
      .update({ enviado_message_id: messageId, enviado_at: new Date().toISOString(), error_detalle: null })
      .eq('id', incomingId);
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

export async function discardInbox(ctx: UserCtx, incomingId: string): Promise<boolean> {
  const { data } = await db().from('incoming_messages')
    .update({ estado: 'descartado', codigo_wa: null })
    .eq('id', incomingId).eq('user_id', ctx.userId).eq('estado', 'pendiente')
    .select('id');
  return (data?.length ?? 0) > 0;
}
