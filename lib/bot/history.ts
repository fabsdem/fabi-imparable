/**
 * Revisión del historial de WhatsApp: busca pendientes en tus chats recientes
 * y los guarda como NO urgentes (Backlog o Esperando respuesta). Nunca van a
 * "Hoy" ni al resumen matutino.
 *
 * Límites de costo: últimos 30 días, máximo 40 chats, 15 mensajes por chat,
 * sin grupos, estados ni canales, y 1 llamada a la IA por chat (gpt-4o-mini).
 */
import { localDate } from '@/lib/dates';
import type { Historial, HistorialInput } from '@/lib/ai/openai';
import { isGroupJid, isStatusOrBroadcastJid, sameJid, splitJid } from '@/lib/whatsapp/jid';
import type { WaHistoryMessage, WhatsAppClient } from '@/lib/whatsapp/types';
import type { UserCtx } from '@/lib/types';

export const HISTORY_LIMITS = { dias: 30, maxChats: 40, mensajesPorChat: 15, pendientesPorChat: 2, concurrencia: 4 };

export interface HistoryTaskRow {
  user_id: string;
  tipo: 'accion_propia' | 'seguimiento';
  estado: 'backlog' | 'esperando';
  titulo: string;
  primer_paso: string;
  urgencia: 'baja';
  notas: string | null;
  contacto_nombre: string;
  contacto_jid: string;
  esperando_desde: string | null;
  recordatorio_borrador: string | null;
  origen: 'historial';
  historial_clave: string;
}

export interface HistoryDeps {
  client: Pick<WhatsAppClient, 'listRecentChats' | 'getChatMessages'>;
  review: (input: HistorialInput) => Promise<Historial>;
  /** Inserta la tarea; devuelve false si ya existía (misma historial_clave) */
  saveTask: (row: HistoryTaskRow) => Promise<boolean>;
  /** Nombre del contacto: el del chat, o el que ya conocemos por mensajes recibidos */
  contactName: (chatId: string, fromChat?: string) => Promise<string>;
  now?: () => Date;
}

export interface HistoryResult {
  chatsRevisados: number;
  chatsConPendientes: number;
  pendientesCreados: number;
  chatsConError: number;
}

const SIN_TEXTO = /^\[(nota de voz|archivo)\]$/;

/** ¿Vale la pena gastar IA en este chat? Necesita al menos un mensaje con texto real. */
export function chatWorthReviewing(msgs: WaHistoryMessage[]): boolean {
  return msgs.some((m) => !SIN_TEXTO.test(m.text) && m.text.replace(/[^\p{L}]/gu, '').length >= 3);
}

export function historyKey(chatId: string, tipo: string): string {
  return `${chatId}:${tipo}`;
}

export function toTaskRow(
  ctx: UserCtx, chatId: string, contacto: string, p: Historial['pendientes'][number],
): HistoryTaskRow {
  const espera = p.tipo === 'espera';
  const desde = /^\d{4}-\d{2}-\d{2}$/.test(p.fecha_origen) ? `${p.fecha_origen}T12:00:00Z` : new Date().toISOString();
  return {
    user_id: ctx.userId,
    tipo: espera ? 'seguimiento' : 'accion_propia',
    estado: espera ? 'esperando' : 'backlog',
    titulo: p.titulo,
    primer_paso: p.primer_paso,
    urgencia: 'baja',
    notas: !espera && p.mensaje_sugerido ? `Mensaje sugerido: ${p.mensaje_sugerido}` : null,
    contacto_nombre: contacto,
    contacto_jid: chatId,
    esperando_desde: espera ? desde : null,
    recordatorio_borrador: espera ? p.mensaje_sugerido || null : null,
    origen: 'historial',
    historial_clave: historyKey(chatId, p.tipo),
  };
}

/** Ejecuta tareas con un máximo de N a la vez. */
async function pool<T>(items: T[], n: number, fn: (item: T) => Promise<void>) {
  const queue = [...items];
  await Promise.all(Array.from({ length: Math.min(n, queue.length) }, async () => {
    while (queue.length) await fn(queue.shift()!);
  }));
}

export async function scanHistory(ctx: UserCtx, deps: HistoryDeps, limits = HISTORY_LIMITS): Promise<HistoryResult> {
  const now = deps.now?.() ?? new Date();
  const since = new Date(now.getTime() - limits.dias * 864e5);
  const own = [ctx.settings.wa_own_jid, ctx.settings.wa_own_lid];

  const chats = (await deps.client.listRecentChats(limits.maxChats * 3))
    .filter((c) => !isGroupJid(c.chatId) && !isStatusOrBroadcastJid(c.chatId))
    .filter((c) => !own.some((o) => sameJid(o, c.chatId)))
    .filter((c) => c.lastTimestamp && c.lastTimestamp >= since)
    .slice(0, limits.maxChats);

  const result: HistoryResult = { chatsRevisados: 0, chatsConPendientes: 0, pendientesCreados: 0, chatsConError: 0 };

  await pool(chats, limits.concurrencia, async (chat) => {
    try {
      const msgs = await deps.client.getChatMessages(chat.chatId, since, limits.mensajesPorChat);
      result.chatsRevisados++;
      if (!chatWorthReviewing(msgs)) return;

      const contacto = await deps.contactName(chat.chatId, chat.name);
      const r = await deps.review({
        fecha_hoy: localDate(ctx.settings.timezone, now),
        contacto,
        mensajes: msgs.slice(-limits.mensajesPorChat).map((m) => ({
          de: m.fromMe ? 'ella' : 'contacto',
          fecha: localDate(ctx.settings.timezone, m.timestamp),
          texto: m.text.slice(0, 500),
        })),
      });

      let creados = 0;
      const vistos = new Set<string>();
      for (const p of r.pendientes.slice(0, limits.pendientesPorChat)) {
        if (vistos.has(p.tipo)) continue; // la clave es chat + tipo
        vistos.add(p.tipo);
        if (await deps.saveTask(toTaskRow(ctx, chat.chatId, contacto, p))) creados++;
      }
      if (creados) {
        result.chatsConPendientes++;
        result.pendientesCreados += creados;
      }
    } catch (err) {
      console.error('[historial] chat con error', chat.chatId, err);
      result.chatsConError++;
    }
  });

  if (chats.length > 0 && result.chatsConError === chats.length) {
    throw new Error('No pude leer ningún chat. Revisa que la sesión de WAHA tenga el "store" activado.');
  }
  return result;
}

export function fallbackName(chatId: string): string {
  return splitJid(chatId).user;
}
