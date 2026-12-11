import { supabaseAdmin } from '@/lib/supabase/admin';
import type { Task, UserCtx } from '@/lib/types';
import type { Command } from './commands';
import { pickMicroTask, todayTasks } from './db';
import { formatTop3, validacionPositiva } from './format';
import { discardInbox, PLACEHOLDER, sendInboxReply } from './replies';
import type { IncomingMessage } from '@/lib/types';
import { moveLastTask } from './brain-drop';
import { contactOptions, createProjectFromMessage, recentNote, runProjectSearch, searchSummary } from './project';

const db = () => supabaseAdmin();

async function taskInSlot(ctx: UserCtx, slot: number): Promise<Task | null> {
  const { data } = await db().from('tasks').select('*')
    .eq('user_id', ctx.userId).eq('hoy_fecha', ctx.today).eq('hoy_slot', slot).eq('estado', 'hoy')
    .maybeSingle();
  return (data as Task) ?? null;
}

async function inboxByCode(ctx: UserCtx, code: string): Promise<IncomingMessage | null> {
  const { data } = await db().from('incoming_messages').select('*')
    .eq('user_id', ctx.userId).eq('codigo_wa', code).eq('estado', 'pendiente')
    .maybeSingle();
  return (data as IncomingMessage) ?? null;
}

const quien = (m: IncomingMessage) => m.sender_nombre ?? 'la persona';

/** Ejecuta un comando y devuelve el texto de respuesta (sin 🤖; sendBot lo agrega). */
export async function runCommand(ctx: UserCtx, cmd: Command): Promise<string> {
  switch (cmd.type) {
    case 'done': {
      const task = await taskInSlot(ctx, cmd.slot);
      if (!task) return `No hay nada pendiente en el lugar ${cmd.slot}. Escribe "lista" para ver tu Top 3.`;
      const { error } = await db().from('tasks')
        .update({ estado: 'hecha', hoy_slot: null, completada_at: new Date().toISOString() })
        .eq('id', task.id);
      if (error) throw error;
      const restantes = (await todayTasks(ctx)).length;
      const cola = restantes === 0
        ? 'Terminaste lo de Hoy. Si te provoca, sube otra; si no, descansa.'
        : `Te ${restantes === 1 ? 'queda 1' : `quedan ${restantes}`}, y hay un lugar libre si quieres sumar otra.`;
      return `${validacionPositiva()} "${task.titulo}" ${cola}`;
    }

    case 'postpone': {
      const task = await taskInSlot(ctx, cmd.slot);
      if (!task) return `No hay nada pendiente en el lugar ${cmd.slot}.`;
      const { error } = await db().from('tasks')
        .update({ estado: 'backlog', hoy_fecha: null, hoy_slot: null, veces_pospuesta: task.veces_pospuesta + 1 })
        .eq('id', task.id);
      if (error) throw error;
      return `Listo, "${task.titulo}" volvió al backlog. El lugar ${cmd.slot} quedó libre, sin culpa.`;
    }

    case 'low_energy': {
      const { error } = await db().from('user_settings')
        .update({ modo_baja_energia: true, modo_baja_energia_fecha: ctx.today })
        .eq('user_id', ctx.userId);
      if (error) throw error;
      const micro = await pickMicroTask(ctx);
      return micro
        ? `Modo suave activado. Solo una cosa: ${micro.titulo} → ${micro.primer_paso ?? 'empieza por lo más fácil'}`
        : 'Modo suave activado. Hoy basta con tomar agua y responder lo urgente.';
    }

    case 'inbox_ok': {
      const msg = await inboxByCode(ctx, cmd.code);
      if (!msg) return `No hay un borrador pendiente con la letra ${cmd.code}.`;
      if (!msg.borrador) return `El mensaje ${cmd.code} no tiene borrador. Usa: editar ${cmd.code} tu respuesta`;
      if (PLACEHOLDER.test(msg.borrador)) {
        return `El borrador ${cmd.code} tiene huecos por completar. Usa: editar ${cmd.code} tu respuesta`;
      }
      const r = await sendInboxReply(ctx, msg.id, msg.borrador, false);
      return r.ok ? `✓ Enviado a ${quien(msg)}.` : r.error;
    }

    case 'inbox_edit': {
      const msg = await inboxByCode(ctx, cmd.code);
      if (!msg) return `No hay un borrador pendiente con la letra ${cmd.code}.`;
      const r = await sendInboxReply(ctx, msg.id, cmd.text, cmd.text !== msg.borrador);
      return r.ok ? `✓ Enviado a ${quien(msg)} con tu texto.` : r.error;
    }

    case 'inbox_no': {
      const msg = await inboxByCode(ctx, cmd.code);
      if (!msg) return `No hay un borrador pendiente con la letra ${cmd.code}.`;
      await discardInbox(ctx, msg.id);
      return `Descartado. ${quien(msg)} sale de tu buzón.`;
    }

    case 'project': {
      const nota = cmd.text ? null : recentNote(ctx.settings);
      const texto = cmd.text ?? nota;
      if (!texto) {
        // "búscalo" solo, justo después de crear un proyecto: busca más opciones para ese
        if (cmd.search && ctx.settings.ultimo_proyecto_id) {
          const nuevas = await runProjectSearch(ctx, ctx.settings.ultimo_proyecto_id);
          return searchSummary(nuevas);
        }
        return 'Mándame primero el mensaje (puedes reenviarlo aquí) y luego escribe "búscalo" o "haz proyecto". También sirve: "haz proyecto: busco local de 80 m2 en el centro".';
      }
      const r = await createProjectFromMessage(ctx, {
        texto, buscar: cmd.search, notaMessageId: nota ? ctx.settings.ultima_nota_message_id : null,
      });
      return r.reply;
    }

    case 'contact_options': {
      const projectId = ctx.settings.ultimo_proyecto_id;
      if (!projectId) return 'Primero crea un proyecto con "búscalo" para tener opciones numeradas.';
      return contactOptions(ctx, projectId, cmd.nums, 'whatsapp');
    }

    case 'move':
      return moveLastTask(ctx, cmd.tag);

    case 'list': {
      const tasks = await todayTasks(ctx);
      return formatTop3(tasks.map((t) => ({ slot: t.hoy_slot!, titulo: t.titulo, primer_paso: t.primer_paso, urgencia: t.urgencia })));
    }
  }
}
