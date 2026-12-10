import { supabaseAdmin } from '@/lib/supabase/admin';
import { morningBriefing, type BriefingInput } from '@/lib/ai/openai';
import { addDays, localWeekday } from '@/lib/dates';
import type { Task, UserCtx } from '@/lib/types';
import { lowEnergyActive, pickMicroTask, promoteToToday, todayOccupied, todayTasks } from './db';
import { briefingEsValido, briefingFallback } from './format';
import { sendBot } from './send';

const db = () => supabaseAdmin();

/**
 * Prepara "Hoy" antes del resumen (máx. 3 pendientes; las hechas no ocupan lugar):
 *  1. Lo que quedó en Hoy de días anteriores se arrastra a hoy (sin marcarlo como atrasado).
 *  2. Si sobran lugares, se suben tareas propias que vencen en ≤ 2 días o son urgentes.
 *  Nunca pasa de 3 (lo garantiza promover_a_hoy en la base de datos).
 */
export async function prepareToday(ctx: UserCtx): Promise<void> {
  const { data: stale } = await db().from('tasks').select('id')
    .eq('user_id', ctx.userId).eq('estado', 'hoy').lt('hoy_fecha', ctx.today)
    .order('hoy_fecha').order('hoy_slot');
  for (const t of stale ?? []) {
    await db().from('tasks').update({ estado: 'backlog', hoy_fecha: null, hoy_slot: null }).eq('id', t.id);
    await promoteToToday(t.id);
  }

  let libres = 3 - (await todayOccupied(ctx));
  if (libres <= 0) return;

  const limite = addDays(ctx.today, 2);
  const { data: candidatas } = await db().from('tasks').select('id')
    .eq('user_id', ctx.userId).eq('estado', 'backlog').eq('tipo', 'accion_propia')
    .or(`urgencia.eq.alta,fecha_limite.lte.${limite}`)
    .order('fecha_limite', { ascending: true, nullsFirst: false })
    .order('urgencia', { ascending: false })
    .limit(libres);
  for (const t of candidatas ?? []) {
    if (libres <= 0) break;
    if (await promoteToToday(t.id)) libres--;
  }
}

/** Reclama el envío del día de forma atómica (evita duplicados si el cron se solapa). */
async function claimBriefing(ctx: UserCtx): Promise<boolean> {
  const { data, error } = await db().from('user_settings')
    .update({ ultimo_briefing_fecha: ctx.today })
    .eq('user_id', ctx.userId)
    .or(`ultimo_briefing_fecha.is.null,ultimo_briefing_fecha.lt.${ctx.today}`)
    .select('user_id');
  if (error) throw error;
  return (data?.length ?? 0) > 0;
}

export async function buildBriefingInput(ctx: UserCtx): Promise<BriefingInput> {
  // El modo baja energía dura solo el día en que se activó
  if (ctx.settings.modo_baja_energia && !lowEnergyActive(ctx)) {
    await db().from('user_settings').update({ modo_baja_energia: false }).eq('user_id', ctx.userId);
  }
  const top = await todayTasks(ctx);

  const { data: segs } = await db().from('v_seguimientos')
    .select('id, contacto_nombre, titulo, dias_esperando, recordatorio_borrador')
    .eq('user_id', ctx.userId)
    .neq('origen', 'historial') // lo del historial es no urgente: no va al resumen
    .order('dias_esperando', { ascending: false })
    .limit(2);

  const { count: buzon } = await db().from('incoming_messages')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', ctx.userId).eq('estado', 'pendiente');

  const low = lowEnergyActive(ctx);
  const micro: Task | null = low ? await pickMicroTask(ctx) : null;

  return {
    nombre: ctx.settings.display_name ?? 'Fabi',
    fecha_hoy: ctx.today,
    dia_semana: localWeekday(ctx.settings.timezone),
    top3: top.map((t) => ({ slot: t.hoy_slot!, titulo: t.titulo, primer_paso: t.primer_paso, urgencia: t.urgencia })),
    seguimientos: (segs ?? []).map((s) => ({
      task_id: s.id, contacto: s.contacto_nombre, titulo: s.titulo,
      dias_esperando: s.dias_esperando, recordatorio_borrador: s.recordatorio_borrador,
    })),
    buzon_pendientes: buzon ?? 0,
    modo_baja_energia: low,
    micro_tarea: micro ? { titulo: micro.titulo, primer_paso: micro.primer_paso } : null,
  };
}

/** Flujo 3: arma y envía el resumen matutino. Devuelve false si ya se había enviado hoy. */
export async function sendMorningBriefing(ctx: UserCtx): Promise<boolean> {
  const previo = ctx.settings.ultimo_briefing_fecha;
  if (!(await claimBriefing(ctx))) return false;

  try {
    await prepareToday(ctx);
    const input = await buildBriefingInput(ctx);

    let mensaje: string;
    try {
      const out = await morningBriefing(input);
      mensaje = briefingEsValido(out.mensaje) ? out.mensaje : briefingFallback(input);
      // Guarda los recordatorios mejorados para el botón de un clic
      const validos = new Set(input.seguimientos.map((s) => s.task_id));
      for (const r of out.recordatorios) {
        if (!validos.has(r.task_id) || !r.texto.trim()) continue;
        await db().from('tasks').update({ recordatorio_borrador: r.texto.trim() })
          .eq('id', r.task_id).eq('user_id', ctx.userId);
      }
    } catch (err) {
      console.error('[briefing] IA falló, uso plantilla', err);
      mensaje = briefingFallback(input);
    }

    await sendBot(ctx, mensaje);
    return true;
  } catch (err) {
    // Libera el reclamo para que el próximo cron (en 5 min) lo reintente
    await db().from('user_settings').update({ ultimo_briefing_fecha: previo }).eq('user_id', ctx.userId);
    throw err;
  }
}
