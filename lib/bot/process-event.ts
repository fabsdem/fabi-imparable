import { supabaseAdmin } from '@/lib/supabase/admin';
import { transcribe } from '@/lib/ai/openai';
import { sameJid, type WaEvent, type WaMessageEvent } from '@/lib/whatsapp';
import type { Linea, UserCtx } from '@/lib/types';
import { parseCommand } from './commands';
import { claimMessage, loadCtxByInstance, setProcessedResult } from './db';
import { startsWithBot } from './format';
import { handleIncoming, markChatAnsweredManually, markFollowupReplied } from './inbox';
import { handleNote } from './notes';
import { analyzeOutgoingSafe } from './outgoing';
import { runCommand } from './run-command';
import { downloadAudio, downloadImage, sendBot } from './send';
import { handleContactRequest, looksLikeContactText } from './contact';
import { rememberNote } from './project';
import { handleBrainDrop } from './brain-drop';
import { looksLikeBrainDrop } from '@/lib/matrix';

export type ProcessResult =
  | 'sin_usuario' | 'conexion' | 'ignorado_bucle' | 'duplicado' | 'ignorado_filtro'
  | 'nota' | 'comando' | 'contacto' | 'proyecto' | 'buzon' | 'respuesta_propia' | 'error';

/** ¿Es el chat propio ("Mis Notas")? Compara contra JID y LID guardados y el dueño informado por el proveedor. */
export function isSelfChat(ctx: UserCtx, ev: WaMessageEvent): boolean {
  if (!ev.fromMe) return false;
  const s = ctx.settings;
  const own = ctx.linea === 'empresa'
    ? [s.wa_empresa_own_jid, s.wa_empresa_own_lid, ev.ownerJid]
    : [s.wa_own_jid, s.wa_own_lid, ev.ownerJid];
  return own.some((o) => sameJid(o, ev.chatId) || sameJid(o, ev.chatAltId));
}

async function learnOwnJid(ctx: UserCtx, ev: WaEvent) {
  if (!ev.ownerJid) return;
  const isLid = ev.ownerJid.endsWith('@lid');
  const field = ctx.linea === 'empresa'
    ? (isLid ? 'wa_empresa_own_lid' : 'wa_empresa_own_jid')
    : (isLid ? 'wa_own_lid' : 'wa_own_jid');
  if (ctx.settings[field]) return;
  await supabaseAdmin().from('user_settings').update({ [field]: ev.ownerJid }).eq('user_id', ctx.userId);
  ctx.settings[field] = ev.ownerJid;
}

async function textOf(ctx: UserCtx, ev: WaMessageEvent, ownNote: boolean): Promise<{ text?: string; transcripcion: string | null }> {
  if (ev.kind !== 'audio') return { text: ev.text, transcripcion: null };
  const audio = await downloadAudio(ctx, ev);
  const t = await transcribe(audio.data, audio.mimeType, { ownNote });
  return { text: t, transcripcion: t };
}

/** Punto de entrada del webhook ya autenticado. Nunca lanza: devuelve el resultado. */
/**
 * ¿Este evento viene del WhatsApp de la empresa aunque llegó sin ?linea=empresa?
 * (un puente copiado en Railway conserva el webhook del original).
 * Se reconoce por la metadata de la sesión o por el número conectado.
 */
export function esDeEmpresa(s: UserCtx['settings'], ev: Pick<WaEvent, 'ownerJid' | 'lineaMeta'>): boolean {
  if (ev.lineaMeta === 'empresa') return true;
  if (!ev.ownerJid) return false;
  const personal = [s.wa_own_jid, s.wa_own_lid].some((o) => sameJid(o, ev.ownerJid));
  const empresa = [s.wa_empresa_own_jid, s.wa_empresa_own_lid].some((o) => sameJid(o, ev.ownerJid));
  return empresa && !personal;
}

export async function processEvent(ev: WaEvent, lineaParam: Linea = 'personal'): Promise<ProcessResult> {
  let linea: Linea = lineaParam === 'empresa' || ev.lineaMeta === 'empresa' ? 'empresa' : 'personal';
  const ctx = await loadCtxByInstance(ev.provider, ev.instance, linea);
  if (!ctx) return 'sin_usuario';
  if (linea === 'personal' && esDeEmpresa(ctx.settings, ev)) { linea = 'empresa'; ctx.linea = 'empresa'; }
  await learnOwnJid(ctx, ev);

  if (ev.type === 'connection') {
    const campo = linea === 'empresa' ? 'wa_empresa_estado' : 'wa_estado';
    await supabaseAdmin().from('user_settings').update({ [campo]: ev.estado }).eq('user_id', ctx.userId);
    return 'conexion';
  }

  // Capa 1: todo lo que empieza con 🤖 es del bot
  if (startsWithBot(ev.text)) {
    await claimMessage(ctx, ev.messageId, ev.provider, 'entrante', 'ignorado_bucle');
    return 'ignorado_bucle';
  }
  // Capa 2 y 3: idempotencia por message_id (incluye los ids que el bot envió)
  if (!(await claimMessage(ctx, ev.messageId, ev.provider))) return 'duplicado';

  let result: ProcessResult = 'ignorado_filtro';
  const self = isSelfChat(ctx, ev);
  try {
    if (ev.isGroup || ev.isStatusOrBroadcast) {
      result = 'ignorado_filtro';
    } else if (self && linea === 'empresa') {
      // Tus notas van en el chat propio del WhatsApp personal; el de la empresa es para brokers
      result = 'ignorado_filtro';
    } else if (self) {
      // ---------- Flujo 1: Mis Notas ----------
      const { text } = await textOf(ctx, ev, true);
      if (!text || startsWithBot(text)) {
        result = 'ignorado_filtro';
      } else {
        const cmd = parseCommand(text);
        if (cmd) {
          await sendBot(ctx, await runCommand(ctx, cmd));
          result = cmd.type === 'project' ? 'proyecto' : 'comando';
        } else {
          // "Contáctalo para el local" con foto, o un texto con teléfono → borrador en el Buzón
          const contacto = ev.image || looksLikeContactText(text)
            ? await handleContactRequest(ctx, {
              instruccion: text,
              image: ev.image ? await downloadImage(ctx, ev) : undefined,
              source: 'whatsapp',
              messageId: ev.messageId,
            })
            : null;
          if (contacto?.handled) {
            await sendBot(ctx, contacto.reply);
            result = 'contacto';
          } else {
            await rememberNote(ctx, text, ev.messageId); // por si después escribe "búscalo"
            // Una lista de 3 o más líneas es un Brain Drop: se acomoda en la matriz
            const reply = looksLikeBrainDrop(text)
              ? (await handleBrainDrop(ctx, text, { messageId: ev.messageId })).reply
              : await handleNote(ctx, text, ev.messageId);
            await sendBot(ctx, reply);
            result = 'nota';
          }
        }
      }
    } else if (ev.fromMe) {
      // Fabi escribió a otra persona desde el teléfono
      await markChatAnsweredManually(ctx, ev.chatId);
      const { text } = await textOf(ctx, ev, true);
      if (text) await analyzeOutgoingSafe(ctx, { chatJid: ev.chatId, contacto: null, texto: text, ultimoDelContacto: null });
      result = 'respuesta_propia';
    } else {
      // ---------- Flujo 2: Buzón de Aprobación ----------
      await markFollowupReplied(ctx, ev);
      if (ev.kind === 'other' && !ev.text) {
        result = 'ignorado_filtro'; // fotos o stickers sin texto
      } else {
        const { text, transcripcion } = await textOf(ctx, ev, false);
        if (text) {
          await handleIncoming(ctx, ev, text, transcripcion);
          result = 'buzon';
        }
      }
    }
  } catch (err) {
    console.error('[webhook] error procesando', ev.messageId, err);
    result = 'error';
    if (self) {
      // Feedback sin culpa: que no se pierda la nota
      await sendBot(ctx, 'No pude procesar esa nota. Reenvíala en un rato y la guardo.').catch(() => {});
    }
  }
  await setProcessedResult(ctx, ev.messageId, result);
  return result;
}
