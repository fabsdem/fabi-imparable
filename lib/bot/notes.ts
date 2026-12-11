import { supabaseAdmin } from '@/lib/supabase/admin';
import { classifyNote, type Clasificacion } from '@/lib/ai/openai';
import { localWeekday } from '@/lib/dates';
import type { UserCtx } from '@/lib/types';
import { cuadranteFrom, extractTags, matchProject } from '@/lib/matrix';
import { promoteToToday, todayOccupied } from './db';

const db = () => supabaseAdmin();

interface SavedTask {
  id: string; titulo: string; primer_paso: string; destino: 'hoy' | 'backlog' | 'esperando'; slot: number | null;
  contacto: string | null; proyecto: string | null; porEtiqueta: boolean;
}

export interface ProjRow { id: string; nombre: string; cuenta_id?: string | null }
export interface CuentaRow { id: string; nombre: string }

/** Cuentas (clientes) activas, para "#heineken". */
export async function activeCuentas(ctx: UserCtx): Promise<CuentaRow[]> {
  const { data } = await db().from('cuentas').select('id, nombre').eq('user_id', ctx.userId).eq('archivado', false).order('orden');
  return (data ?? []) as CuentaRow[];
}

/**
 * "#algo" → proyecto o cuenta. Si es una cuenta con un solo proyecto activo, va a ese proyecto;
 * si tiene varios (o ninguno), la tarea queda en la cuenta.
 */
export function resolveTag<P extends ProjRow>(tag: string, projects: P[], cuentas: CuentaRow[]): { project: P | null; cuenta: CuentaRow | null } {
  const project = matchProject(tag, projects);
  if (project) return { project, cuenta: null };
  const cuenta = matchProject(tag, cuentas);
  if (!cuenta) return { project: null, cuenta: null };
  const suyos = projects.filter((p) => p.cuenta_id === cuenta.id);
  return suyos.length === 1 ? { project: suyos[0], cuenta: null } : { project: null, cuenta };
}

/** Busca el chat de un contacto por nombre entre los mensajes recibidos (para recordatorios en un clic). */
async function contactJidByName(ctx: UserCtx, name: string | null): Promise<string | null> {
  if (!name) return null;
  const safe = name.replace(/[%_]/g, '');
  const { data } = await db().from('incoming_messages').select('chat_jid')
    .eq('user_id', ctx.userId).ilike('sender_nombre', `%${safe}%`)
    .order('recibido_at', { ascending: false }).limit(1);
  return data?.[0]?.chat_jid ?? null;
}

type Origen = 'whatsapp_nota' | 'dashboard';

async function saveClassified(
  ctx: UserCtx, c: Clasificacion, messageId: string, projects: ProjRow[], origen: Origen, forced: ProjRow | null,
  forcedCuenta: CuentaRow | null = null,
): Promise<SavedTask> {
  // #etiqueta (o el proyecto elegido en la app) manda; si no, lo que adivine la IA
  const proyecto = forced ?? (c.proyecto ? projects.find((p) => p.nombre.toLowerCase() === c.proyecto!.toLowerCase()) ?? null : null);
  const projectId = proyecto?.id ?? null;
  const esSeguimiento = c.tipo === 'seguimiento';

  const { data: task, error } = await db().from('tasks').insert({
    user_id: ctx.userId,
    project_id: projectId,
    cuenta_id: forcedCuenta?.id ?? null,
    tipo: c.tipo,
    estado: esSeguimiento ? 'esperando' : 'backlog',
    titulo: c.titulo,
    primer_paso: c.primer_paso,
    urgencia: c.urgencia,
    cuadrante: cuadranteFrom(c, ctx.today),
    fecha_limite: c.fecha_limite,
    es_micro: c.es_micro,
    contacto_nombre: esSeguimiento ? c.contacto : null,
    contacto_jid: esSeguimiento ? await contactJidByName(ctx, c.contacto) : null,
    esperando_desde: esSeguimiento ? new Date().toISOString() : null,
    recordatorio_borrador: esSeguimiento ? c.recordatorio_borrador : null,
    origen,
    origen_message_id: origen === 'whatsapp_nota' ? messageId : null,
  }).select('id').single();
  if (error) throw error;

  let slot: number | null = null;
  if (c.tipo === 'accion_propia' && c.para_hoy) slot = await promoteToToday(task.id);

  return {
    id: task.id as string,
    proyecto: proyecto?.nombre ?? forcedCuenta?.nombre ?? null,
    porEtiqueta: !!forced || !!forcedCuenta,
    titulo: c.titulo,
    primer_paso: c.primer_paso,
    destino: esSeguimiento ? 'esperando' : slot ? 'hoy' : 'backlog',
    slot,
    contacto: c.contacto,
  };
}

function confirmation(t: SavedTask): string {
  const enProyecto = t.proyecto ? ` 📁 ${t.proyecto}` : '';
  if (t.destino === 'hoy') return `Guardado en Musts (lugar ${t.slot}): ${t.titulo}${enProyecto} | Paso 1: ${t.primer_paso}`;
  if (t.destino === 'esperando') return `Seguimiento${t.contacto ? ` con ${t.contacto}` : ''}: ${t.titulo}${enProyecto} | Paso 1: ${t.primer_paso}`;
  return `Guardado: ${t.titulo}${enProyecto} | Paso 1: ${t.primer_paso}`;
}

/** Proyectos activos de la usuaria (para etiquetas y para la IA). */
export async function activeProjects(ctx: UserCtx): Promise<(ProjRow & { area: 'trabajo' | 'personal' })[]> {
  const { data } = await db().from('projects').select('id, nombre, area, cuenta_id')
    .eq('user_id', ctx.userId).eq('archivado', false).order('orden');
  return (data ?? []).map((p) => ({
    id: p.id as string, nombre: p.nombre as string, area: (p.area ?? 'personal') as 'trabajo' | 'personal',
    cuenta_id: (p.cuenta_id as string | null) ?? null,
  }));
}

async function rememberTask(ctx: UserCtx, taskId: string) {
  await db().from('user_settings').update({ ultima_tarea_id: taskId }).eq('user_id', ctx.userId);
}

/** Flujo 1: nota propia → IA → tarea → texto de confirmación (sin 🤖; sendBot lo agrega). */
export async function handleNote(
  ctx: UserCtx, notaOriginal: string, messageId: string, origen: Origen = 'whatsapp_nota', projectId: string | null = null,
): Promise<string> {
  const projects = await activeProjects(ctx);

  // "#crex pagar comisión" → proyecto CREX; la etiqueta no llega a la IA
  const { tags, clean } = extractTags(notaOriginal);
  const nota = clean || notaOriginal;
  let forced: ProjRow | null = projectId ? projects.find((p) => p.id === projectId) ?? null : null;
  let forcedCuenta: CuentaRow | null = null;
  let etiquetaDesconocida: string | null = null;
  if (!forced && tags.length) {
    const r = resolveTag(tags[0], projects, await activeCuentas(ctx));
    forced = r.project;
    forcedCuenta = r.cuenta;
    if (!forced && !forcedCuenta) etiquetaDesconocida = tags[0];
  }

  const base = {
    fecha_hoy: ctx.today,
    dia_semana: localWeekday(ctx.settings.timezone),
    zona_horaria: ctx.settings.timezone,
    proyectos: forced || forcedCuenta ? [] : projects.map((p) => p.nombre),
  };

  const c = await classifyNote({ ...base, hoy_ocupados: await todayOccupied(ctx), nota });
  const saved = await saveClassified(ctx, c, messageId, projects, origen, forced, forcedCuenta);
  await rememberTask(ctx, saved.id);
  const lines = [confirmation(saved)];

  // Si la nota traía una segunda idea, se guarda también (una sola vez, sin recursión infinita)
  if (c.nota_extra) {
    const extra = await classifyNote({ ...base, hoy_ocupados: await todayOccupied(ctx), nota: c.nota_extra });
    const saved2 = await saveClassified(ctx, { ...extra, nota_extra: null }, messageId, projects, origen, forced, forcedCuenta);
    lines.push(`+ También: ${confirmation(saved2)}`);
  }

  if (etiquetaDesconocida) {
    lines.push(`No tengo una cuenta ni un proyecto #${etiquetaDesconocida}. Créalo en la app o escribe "mover a #otro".`);
  } else if (saved.proyecto && !saved.porEtiqueta && origen === 'whatsapp_nota') {
    lines.push('Si no va ahí: "mover a #otro".');
  } else if (!saved.proyecto && projects.length && origen === 'whatsapp_nota') {
    lines.push('Para ponerla en un proyecto: "mover a #nombre".');
  }
  return lines.join('\n');
}
