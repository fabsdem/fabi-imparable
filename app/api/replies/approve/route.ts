/**
 * POST /api/replies/approve
 * Acciones del Buzón de Aprobación y de Seguimientos desde el dashboard.
 * Auth: Authorization: Bearer <access_token de Supabase de la usuaria>.
 *
 * Cuerpo (JSON), una de:
 *  { action: 'approve', incomingId }
 *  { action: 'edit',    incomingId, text }
 *  { action: 'discard', incomingId }
 *  { action: 'convert', incomingId, task?: { tipo, titulo, primer_paso, project_id? } }
 *  { action: 'remind',  taskId, text? }
 */
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { supabaseAdmin, userIdFromRequest } from '@/lib/supabase/admin';
import { loadCtxByUser } from '@/lib/bot/db';
import { sendAsUser } from '@/lib/bot/send';
import { discardInbox, PLACEHOLDER, sendInboxReply } from '@/lib/bot/replies';
import type { IncomingMessage, Task, UserCtx } from '@/lib/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 30;

const TaskInput = z.object({
  tipo: z.enum(['accion_propia', 'seguimiento']),
  titulo: z.string().trim().min(1).max(200),
  primer_paso: z.string().trim().min(1).max(200),
  project_id: z.string().uuid().nullish(),
});

const Body = z.discriminatedUnion('action', [
  z.object({ action: z.literal('approve'), incomingId: z.string().uuid() }),
  z.object({ action: z.literal('edit'), incomingId: z.string().uuid(), text: z.string().trim().min(1).max(4000) }),
  z.object({ action: z.literal('discard'), incomingId: z.string().uuid() }),
  z.object({ action: z.literal('convert'), incomingId: z.string().uuid(), task: TaskInput.optional() }),
  z.object({ action: z.literal('remind'), taskId: z.string().uuid(), text: z.string().trim().min(1).max(4000).optional() }),
]);

const db = () => supabaseAdmin();
const json = (status: number, body: Record<string, unknown>) => NextResponse.json(body, { status });

async function loadIncoming(ctx: UserCtx, id: string): Promise<IncomingMessage | null> {
  const { data } = await db().from('incoming_messages').select('*')
    .eq('id', id).eq('user_id', ctx.userId).maybeSingle();
  return (data as IncomingMessage) ?? null;
}

async function reply(ctx: UserCtx, incomingId: string, text: string, editado: boolean) {
  const r = await sendInboxReply(ctx, incomingId, text, editado);
  return r.ok
    ? json(200, { ok: true, estado: 'enviado', messageId: r.messageId })
    : json(r.status, { ok: false, error: r.error });
}

export async function POST(req: Request) {
  const userId = await userIdFromRequest(req);
  if (!userId) return json(401, { ok: false, error: 'Sesión no válida' });

  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return json(400, { ok: false, error: 'Cuerpo inválido', detalle: parsed.error.issues });
  const body = parsed.data;
  const ctx = await loadCtxByUser(userId);

  switch (body.action) {
    case 'approve': {
      const msg = await loadIncoming(ctx, body.incomingId);
      if (!msg) return json(404, { ok: false, error: 'No encontrado' });
      if (!msg.borrador) return json(422, { ok: false, error: 'No hay borrador para aprobar.' });
      if (PLACEHOLDER.test(msg.borrador)) {
        return json(422, { ok: false, error: 'El borrador tiene espacios por completar, como [hora]. Edítalo antes de enviar.' });
      }
      return reply(ctx, msg.id, msg.borrador, false);
    }

    case 'edit': {
      const msg = await loadIncoming(ctx, body.incomingId);
      if (!msg) return json(404, { ok: false, error: 'No encontrado' });
      return reply(ctx, msg.id, body.text, body.text !== msg.borrador);
    }

    case 'discard': {
      if (!(await discardInbox(ctx, body.incomingId))) return json(409, { ok: false, error: 'Este mensaje ya no está pendiente.' });
      return json(200, { ok: true, estado: 'descartado' });
    }

    case 'convert': {
      const msg = await loadIncoming(ctx, body.incomingId);
      if (!msg) return json(404, { ok: false, error: 'No encontrado' });
      const t = body.task ?? msg.sugerencia_tarea;
      if (!t) return json(422, { ok: false, error: 'Falta la tarea: no hay sugerencia de la IA.' });
      const seguimiento = t.tipo === 'seguimiento';
      const { data: task, error } = await db().from('tasks').insert({
        user_id: userId,
        project_id: body.task?.project_id ?? null,
        tipo: t.tipo,
        estado: seguimiento ? 'esperando' : 'backlog',
        titulo: t.titulo,
        primer_paso: t.primer_paso,
        contacto_nombre: msg.sender_nombre,
        contacto_jid: msg.chat_jid,
        esperando_desde: seguimiento ? new Date().toISOString() : null,
        origen: 'whatsapp_buzon',
        origen_message_id: msg.wa_message_id,
        incoming_message_id: msg.id,
      }).select('id').single();
      if (error) return json(500, { ok: false, error: error.message });
      // Si el mensaje seguía pendiente, se cierra como convertido (si ya se respondió, queda enviado)
      await db().from('incoming_messages').update({ convertido_task_id: task.id }).eq('id', msg.id);
      await db().from('incoming_messages').update({ estado: 'convertido', codigo_wa: null })
        .eq('id', msg.id).eq('estado', 'pendiente');
      return json(200, { ok: true, taskId: task.id });
    }

    case 'remind': {
      const { data } = await db().from('tasks').select('*')
        .eq('id', body.taskId).eq('user_id', userId).eq('estado', 'esperando').maybeSingle();
      const task = data as (Task & { ultimo_recordatorio_at: string | null }) | null;
      if (!task) return json(404, { ok: false, error: 'Seguimiento no encontrado' });
      if (!task.contacto_jid) return json(422, { ok: false, error: 'Este seguimiento no tiene chat asociado. Copia el texto y envíalo a mano.' });
      const text = body.text ?? task.recordatorio_borrador;
      if (!text) return json(422, { ok: false, error: 'No hay texto de recordatorio.' });
      try {
        const messageId = await sendAsUser(ctx, task.contacto_jid, text, (task as Task & { wa_linea?: 'personal' | 'empresa' }).wa_linea ?? 'personal');
        await db().from('tasks').update({
          ultimo_recordatorio_at: new Date().toISOString(),
          recordatorios_enviados: task.recordatorios_enviados + 1,
          recordatorio_borrador: text,
        }).eq('id', task.id);
        return json(200, { ok: true, messageId });
      } catch {
        return json(502, { ok: false, error: 'WhatsApp no aceptó el envío. Intenta de nuevo en un momento.' });
      }
    }
  }
}
