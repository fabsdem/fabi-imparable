/**
 * Brain Drop: vacía la cabeza de golpe (una lista, por WhatsApp o en la app) y la IA
 * acomoda cada pendiente en la matriz urgente/importante, con su proyecto si encaja.
 * Todo queda fuera de Musts salvo lo urgente e importante que vence hoy (si hay lugar).
 */
import { supabaseAdmin } from '@/lib/supabase/admin';
import { organizeBrainDrop, type BrainDrop } from '@/lib/ai/openai';
import { localWeekday } from '@/lib/dates';
import { CUADRANTE_CORTO, extractTags, matchProject, urgenciaDe } from '@/lib/matrix';
import type { Cuadrante, UserCtx } from '@/lib/types';
import { promoteToToday } from './db';
import { activeCuentas, activeProjects, resolveTag, type ProjRow } from './notes';

const db = () => supabaseAdmin();
export const MAX_BRAIN_DROP = 15;

export interface BrainDropResult { guardadas: number; reply: string; porCuadrante: Record<Cuadrante, number> }

/** Arma las filas a guardar (función pura, se prueba en tests/). */
export function brainDropRows(
  ai: BrainDrop, projects: ProjRow[], forced: ProjRow | null, userId: string, today: string,
) {
  return ai.items.slice(0, MAX_BRAIN_DROP).map((it) => {
    const proyecto = forced
      ?? (it.proyecto ? projects.find((p) => p.nombre.toLowerCase() === it.proyecto!.toLowerCase()) ?? matchProject(it.proyecto, projects) : null);
    return {
      user_id: userId,
      project_id: proyecto?.id ?? null,
      tipo: 'accion_propia' as const,
      estado: 'backlog' as const,
      titulo: it.titulo.slice(0, 200),
      primer_paso: it.primer_paso.slice(0, 200),
      cuadrante: it.cuadrante,
      urgencia: urgenciaDe(it.cuadrante, it.cuadrante === 'in' ? 'media' : 'baja'),
      fecha_limite: it.fecha_limite,
      es_micro: it.es_micro,
      origen: 'brain_drop' as const,
      _proyecto: proyecto?.nombre ?? null,
      _hoy: it.cuadrante === 'ui' && !!it.fecha_limite && it.fecha_limite <= today,
    };
  });
}

export async function handleBrainDrop(
  ctx: UserCtx, textoOriginal: string, opts: { projectId?: string | null; messageId?: string | null } = {},
): Promise<BrainDropResult> {
  const projects = await activeProjects(ctx);
  // Una sola etiqueta para todo el texto ("#crex" sola en una línea) o el proyecto elegido en la app
  const { tags } = extractTags(textoOriginal);
  let forced: ProjRow | null = opts.projectId ? projects.find((p) => p.id === opts.projectId) ?? null : null;
  if (!forced && tags.length === 1 && /^\s*#\S+\s*$/m.test(textoOriginal)) forced = resolveTag(tags[0], projects, await activeCuentas(ctx)).project;

  const ai = await organizeBrainDrop({
    texto: textoOriginal.slice(0, 6000),
    fecha_hoy: ctx.today,
    dia_semana: localWeekday(ctx.settings.timezone),
    zona_horaria: ctx.settings.timezone,
    proyectos: projects.map((p) => ({ nombre: p.nombre, area: p.area })),
    proyecto_elegido: forced?.nombre ?? null,
  });

  const rows = brainDropRows(ai, projects, forced, ctx.userId, ctx.today);
  const porCuadrante: Record<Cuadrante, number> = { ui: 0, in: 0, un: 0, nn: 0 };
  if (!rows.length) {
    return { guardadas: 0, porCuadrante, reply: 'No encontré pendientes en ese texto. Escribe uno por línea y lo acomodo.' };
  }

  const { data, error } = await db().from('tasks')
    .insert(rows.map(({ _proyecto, _hoy, ...r }) => ({ ...r, origen_message_id: opts.messageId ?? null })))
    .select('id');
  if (error) throw error;

  const subidas: string[] = [];
  for (let i = 0; i < rows.length; i++) {
    porCuadrante[rows[i].cuadrante]++;
    if (rows[i]._hoy && data?.[i]) {
      const slot = await promoteToToday(data[i].id as string);
      if (slot) subidas.push(`${slot}. ${rows[i].titulo}`);
    }
  }
  if (data?.length) {
    await db().from('user_settings').update({ ultima_tarea_id: data[data.length - 1].id }).eq('user_id', ctx.userId);
  }

  const lines = [`🧠 Brain Drop: acomodé ${rows.length} ${rows.length === 1 ? 'pendiente' : 'pendientes'}.`];
  const urgentes = rows.filter((r) => r.cuadrante === 'ui');
  if (urgentes.length) {
    lines.push(`*${CUADRANTE_CORTO.ui}:*`);
    for (const r of urgentes.slice(0, 5)) lines.push(`• ${r.titulo}${r._proyecto ? ` 📁 ${r._proyecto}` : ''} | Paso 1: ${r.primer_paso}`);
  }
  const resto = (['in', 'un', 'nn'] as Cuadrante[]).filter((c) => porCuadrante[c]).map((c) => `${CUADRANTE_CORTO[c]}: ${porCuadrante[c]}`);
  if (resto.length) lines.push(resto.join(' · '));
  if (subidas.length) lines.push(`Subí a Musts lo que vence hoy: ${subidas.join(', ')}`);
  lines.push('Todo está en la matriz de la app. Nada se pierde.');
  return { guardadas: rows.length, porCuadrante, reply: lines.join('\n') };
}

/** "mover a #crex": cambia de proyecto la última tarea guardada. */
export async function moveLastTask(ctx: UserCtx, tag: string): Promise<string> {
  const taskId = ctx.settings.ultima_tarea_id;
  if (!taskId) return 'No tengo una tarea reciente para mover. Escribe la tarea con su etiqueta, ej. "#crex llamar a Luis".';
  const projects = await activeProjects(ctx);
  const cuentas = await activeCuentas(ctx);
  const sin = /^(ninguno|ninguna|nada|sin proyecto)$/i.test(tag.trim());
  const r = sin ? { project: null, cuenta: null } : resolveTag(tag, projects, cuentas);
  if (!sin && !r.project && !r.cuenta) {
    const nombres = [...cuentas, ...projects].slice(0, 10).map((p) => p.nombre).join(', ');
    return `No encontré una cuenta o proyecto parecido a "${tag}".${nombres ? ` Tienes: ${nombres}.` : ''}`;
  }
  const { data, error } = await db().from('tasks').update({ project_id: r.project?.id ?? null, cuenta_id: r.cuenta?.id ?? null })
    .eq('id', taskId).eq('user_id', ctx.userId).select('titulo').maybeSingle();
  if (error) throw error;
  if (!data) return 'Esa tarea ya no existe.';
  const destino = r.project?.nombre ?? r.cuenta?.nombre;
  return destino ? `Listo: "${data.titulo}" ahora está en 📁 ${destino}.` : `Listo: "${data.titulo}" quedó sin proyecto.`;
}
