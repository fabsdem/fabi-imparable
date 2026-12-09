/** Corre la revisión del historial con la base de datos, WAHA y OpenAI reales, y la registra. */
import { supabaseAdmin } from '@/lib/supabase/admin';
import { reviewChatHistory } from '@/lib/ai/openai';
import { whatsappClient } from '@/lib/whatsapp';
import type { UserCtx } from '@/lib/types';
import { fallbackName, HISTORY_LIMITS, scanHistory, type HistoryResult } from './history';

const db = () => supabaseAdmin();

export class HistoryBusyError extends Error {}

export async function runHistoryScan(ctx: UserCtx): Promise<HistoryResult & { id: string }> {
  const { wa_provider, wa_instance_name } = ctx.settings;
  if (!wa_instance_name) throw new Error('Primero conecta WhatsApp en Ajustes.');

  // Una revisión que quedó colgada más de 15 min se da por terminada con error
  await db().from('historial_escaneos')
    .update({ estado: 'error', error: 'Se interrumpió', terminado_at: new Date().toISOString() })
    .eq('user_id', ctx.userId).eq('estado', 'en_curso')
    .lt('iniciado_at', new Date(Date.now() - 15 * 60_000).toISOString());

  const { data: run, error } = await db().from('historial_escaneos')
    .insert({ user_id: ctx.userId, dias: HISTORY_LIMITS.dias }).select('id').single();
  if (error) {
    if (error.code === '23505') throw new HistoryBusyError('Ya hay una revisión en curso. Espera a que termine.');
    throw error;
  }

  try {
    const result = await scanHistory(ctx, {
      client: whatsappClient(wa_provider, wa_instance_name),
      review: reviewChatHistory,
      async saveTask(row) {
        const { error: e } = await db().from('tasks').insert(row);
        if (!e) return true;
        if (e.code === '23505') return false; // ya existía: no se duplica
        throw e;
      },
      async contactName(chatId, fromChat) {
        if (fromChat) return fromChat;
        const { data } = await db().from('incoming_messages').select('sender_nombre')
          .eq('user_id', ctx.userId).eq('chat_jid', chatId).not('sender_nombre', 'is', null).limit(1);
        return data?.[0]?.sender_nombre ?? fallbackName(chatId);
      },
    });
    await db().from('historial_escaneos').update({
      estado: 'terminado',
      chats_revisados: result.chatsRevisados,
      chats_con_pendientes: result.chatsConPendientes,
      pendientes_creados: result.pendientesCreados,
      terminado_at: new Date().toISOString(),
    }).eq('id', run.id);
    return { ...result, id: run.id };
  } catch (err) {
    await db().from('historial_escaneos')
      .update({ estado: 'error', error: (err as Error).message, terminado_at: new Date().toISOString() })
      .eq('id', run.id);
    throw err;
  }
}
