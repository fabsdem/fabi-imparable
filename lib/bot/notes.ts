import { supabaseAdmin } from '@/lib/supabase/admin';
import { classifyNote, type Clasificacion } from '@/lib/ai/openai';
import { localWeekday } from '@/lib/dates';
import type { UserCtx } from '@/lib/types';
import { promoteToToday, todayOccupied } from './db';

const db = () => supabaseAdmin();

interface SavedTask { titulo: string; primer_paso: string; destino: 'hoy' | 'backlog' | 'esperando'; slot: number | null; contacto: string | null }

async function projectIdByName(ctx: UserCtx, name: string | null): Promise<string | null> {
  if (!name) return null;
  const { data } = await db().from('projects').select('id, nombre')
    .eq('user_id', ctx.userId).eq('archivado', false).ilike('nombre', name).limit(1);
  return data?.[0]?.id ?? null;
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

async function saveClassified(ctx: UserCtx, c: Clasificacion, messageId: string, projects: string[], origen: Origen): Promise<SavedTask> {
  const projectId = projects.length ? await projectIdByName(ctx, c.proyecto) : null;
  const esSeguimiento = c.tipo === 'seguimiento';

  const { data: task, error } = await db().from('tasks').insert({
    user_id: ctx.userId,
    project_id: projectId,
    tipo: c.tipo,
    estado: esSeguimiento ? 'esperando' : 'backlog',
    titulo: c.titulo,
    primer_paso: c.primer_paso,
    urgencia: c.urgencia,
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
    titulo: c.titulo,
    primer_paso: c.primer_paso,
    destino: esSeguimiento ? 'esperando' : slot ? 'hoy' : 'backlog',
    slot,
    contacto: c.contacto,
  };
}

function confirmation(t: SavedTask): string {
  if (t.destino === 'hoy') return `Guardado en Hoy (lugar ${t.slot}): ${t.titulo} | Paso 1: ${t.primer_paso}`;
  if (t.destino === 'esperando') return `Seguimiento${t.contacto ? ` con ${t.contacto}` : ''}: ${t.titulo} | Paso 1: ${t.primer_paso}`;
  return `Guardado en Backlog: ${t.titulo} | Paso 1: ${t.primer_paso}`;
}

/** Flujo 1: nota propia → IA → tarea → texto de confirmación (sin 🤖; sendBot lo agrega). */
export async function handleNote(ctx: UserCtx, nota: string, messageId: string, origen: Origen = 'whatsapp_nota'): Promise<string> {
  const { data: projs } = await db().from('projects').select('nombre')
    .eq('user_id', ctx.userId).eq('archivado', false).order('orden');
  const projects = (projs ?? []).map((p) => p.nombre as string);

  const base = {
    fecha_hoy: ctx.today,
    dia_semana: localWeekday(ctx.settings.timezone),
    zona_horaria: ctx.settings.timezone,
    proyectos: projects,
  };

  const c = await classifyNote({ ...base, hoy_ocupados: await todayOccupied(ctx), nota });
  const saved = await saveClassified(ctx, c, messageId, projects, origen);
  const lines = [confirmation(saved)];

  // Si la nota traía una segunda idea, se guarda también (una sola vez, sin recursión infinita)
  if (c.nota_extra) {
    const extra = await classifyNote({ ...base, hoy_ocupados: await todayOccupied(ctx), nota: c.nota_extra });
    const saved2 = await saveClassified(ctx, { ...extra, nota_extra: null }, messageId, projects, origen);
    lines.push(`+ También: ${confirmation(saved2)}`);
  }
  return lines.join('\n');
}
