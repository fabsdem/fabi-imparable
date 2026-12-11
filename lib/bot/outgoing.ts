/**
 * Propuestas 2 y 3: analiza lo que Fabi le envía a otra persona.
 *  - Promesa ("te lo mando mañana")   → tarea propia con fecha y primer paso.
 *  - Espera ("¿me mandas la factura?") → seguimiento en "Esperando respuesta".
 * Avisa en el chat propio con 🤖. Nunca lanza: un fallo aquí no debe romper un envío.
 */
import { supabaseAdmin } from '@/lib/supabase/admin';
import { analyzeOutgoing } from '@/lib/ai/openai';
import { localWeekday } from '@/lib/dates';
import { splitJid } from '@/lib/whatsapp/jid';
import type { UserCtx } from '@/lib/types';
import { sendBot } from './send';

const db = () => supabaseAdmin();

export interface OutgoingInput {
  chatJid: string;
  contacto: string | null;
  texto: string;
  ultimoDelContacto: string | null;
}

/** Filtro barato antes de llamar a la IA: mensajes muy cortos o solo emojis no prometen nada. */
export function worthAnalyzing(texto: string): boolean {
  const letras = texto.replace(/[^\p{L}]/gu, '');
  return letras.length >= 8;
}

async function contactName(ctx: UserCtx, chatJid: string, fallback: string | null): Promise<string> {
  if (fallback) return fallback;
  const { data } = await db().from('incoming_messages').select('sender_nombre')
    .eq('user_id', ctx.userId).eq('chat_jid', chatJid).not('sender_nombre', 'is', null)
    .order('recibido_at', { ascending: false }).limit(1);
  return data?.[0]?.sender_nombre ?? splitJid(chatJid).user;
}

async function lastFromContact(ctx: UserCtx, chatJid: string): Promise<string | null> {
  const { data } = await db().from('incoming_messages').select('texto_original, transcripcion')
    .eq('user_id', ctx.userId).eq('chat_jid', chatJid)
    .order('recibido_at', { ascending: false }).limit(1);
  return data?.[0]?.texto_original ?? data?.[0]?.transcripcion ?? null;
}

/** "2026-12-12" → "vie 12" */
export function fechaCorta(iso: string): string {
  return new Intl.DateTimeFormat('es', { timeZone: 'UTC', weekday: 'short', day: 'numeric' })
    .format(new Date(`${iso}T12:00:00Z`)).replace('.', '').replace(',', '');
}

export async function analyzeOutgoingSafe(ctx: UserCtx, input: OutgoingInput): Promise<void> {
  try {
    if (!ctx.settings.detectar_promesas || !worthAnalyzing(input.texto)) return;

    const contacto = await contactName(ctx, input.chatJid, input.contacto);
    const r = await analyzeOutgoing({
      fecha_hoy: ctx.today,
      dia_semana: localWeekday(ctx.settings.timezone),
      zona_horaria: ctx.settings.timezone,
      contacto,
      mensaje_de_ella: input.texto,
      ultimo_mensaje_del_contacto: input.ultimoDelContacto ?? (await lastFromContact(ctx, input.chatJid)),
    });

    const avisos: string[] = [];

    if (r.promesa) {
      const { error } = await db().from('tasks').insert({
        user_id: ctx.userId,
        tipo: 'accion_propia',
        estado: 'backlog',
        titulo: r.promesa.titulo,
        primer_paso: r.promesa.primer_paso,
        fecha_limite: r.promesa.fecha_limite,
        urgencia: r.promesa.urgencia,
        contacto_nombre: contacto,
        contacto_jid: input.chatJid,
        wa_linea: ctx.linea ?? 'personal',
        origen: 'whatsapp_saliente',
      });
      if (error) throw error;
      const cuando = r.promesa.fecha_limite ? ` (${fechaCorta(r.promesa.fecha_limite)})` : '';
      avisos.push(`Anoté tu promesa a ${contacto}: ${r.promesa.titulo}${cuando} | Paso 1: ${r.promesa.primer_paso}`);
    }

    if (r.espera) {
      // Si ya hay una espera abierta con esa persona, se refresca en lugar de duplicarla
      const { data: abierta } = await db().from('tasks').select('id')
        .eq('user_id', ctx.userId).eq('estado', 'esperando').eq('contacto_jid', input.chatJid).limit(1);
      if (abierta?.length) {
        await db().from('tasks').update({ recordatorio_borrador: r.espera.recordatorio_borrador, contacto_respondio_at: null })
          .eq('id', abierta[0].id);
      } else {
        const { error } = await db().from('tasks').insert({
          user_id: ctx.userId,
          tipo: 'seguimiento',
          estado: 'esperando',
          titulo: r.espera.titulo,
          primer_paso: `Revisar si ${contacto} respondió`,
          contacto_nombre: contacto,
          contacto_jid: input.chatJid,
        wa_linea: ctx.linea ?? 'personal',
          esperando_desde: new Date().toISOString(),
          recordatorio_borrador: r.espera.recordatorio_borrador,
          origen: 'whatsapp_saliente',
        });
        if (error) throw error;
        avisos.push(`Te aviso si ${contacto} no responde: ${r.espera.titulo}`);
      }
    }

    if (avisos.length) await sendBot(ctx, avisos.join('\n'));
  } catch (err) {
    console.error('[outgoing] no se pudo analizar el mensaje saliente', err);
  }
}
