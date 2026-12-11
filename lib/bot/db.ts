import { supabaseAdmin } from '@/lib/supabase/admin';
import { localDate } from '@/lib/dates';
import type { Linea, Task, UserCtx, UserSettings, WaProviderName } from '@/lib/types';

const db = () => supabaseAdmin();

export async function loadCtxByInstance(provider: WaProviderName, instance: string, linea: Linea = 'personal'): Promise<UserCtx | null> {
  // El WhatsApp de la empresa es un segundo servicio WAHA: se reconoce por su sesión guardada en Ajustes
  const q = linea === 'empresa'
    ? db().from('user_settings').select('*').eq('wa_empresa_instance', instance)
    : db().from('user_settings').select('*').eq('wa_instance_name', instance).eq('wa_provider', provider);
  const { data, error } = await q.maybeSingle();
  if (error) throw error;
  if (!data) return null;
  return { ...ctxFromSettings(data as UserSettings), linea };
}

export async function loadCtxByUser(userId: string): Promise<UserCtx> {
  const { data, error } = await db().from('user_settings').select('*').eq('user_id', userId).single();
  if (error) throw error;
  return ctxFromSettings(data as UserSettings);
}

export function ctxFromSettings(settings: UserSettings): UserCtx {
  return { userId: settings.user_id, settings, today: localDate(settings.timezone) };
}

/**
 * Capa 2 contra bucles: reclama el message_id de forma atómica.
 * Devuelve false si ya existía (reintento del proveedor o eco del bot).
 */
export async function claimMessage(
  ctx: UserCtx, messageId: string, provider: WaProviderName,
  direccion: 'entrante' | 'saliente_bot' = 'entrante', resultado: string | null = null,
): Promise<boolean> {
  const { data, error } = await db()
    .from('processed_messages')
    .upsert(
      { user_id: ctx.userId, message_id: messageId, provider, direccion, resultado },
      { onConflict: 'user_id,message_id', ignoreDuplicates: true },
    )
    .select('message_id');
  if (error) throw error;
  return (data?.length ?? 0) > 0;
}

export async function setProcessedResult(ctx: UserCtx, messageId: string, resultado: string) {
  await db().from('processed_messages').update({ resultado })
    .eq('user_id', ctx.userId).eq('message_id', messageId);
}

export async function todayTasks(ctx: UserCtx): Promise<Task[]> {
  const { data, error } = await db().from('tasks').select('*')
    .eq('user_id', ctx.userId).eq('hoy_fecha', ctx.today).eq('estado', 'hoy')
    .order('hoy_slot');
  if (error) throw error;
  return (data ?? []) as Task[];
}

/** Lugares ocupados en Hoy: solo las pendientes (las hechas liberan su lugar). Máximo 3 a la vez. */
export async function todayOccupied(ctx: UserCtx): Promise<number> {
  const { count, error } = await db().from('tasks').select('id', { count: 'exact', head: true })
    .eq('user_id', ctx.userId).eq('hoy_fecha', ctx.today).eq('estado', 'hoy');
  if (error) throw error;
  return count ?? 0;
}

/** Sube una tarea a Hoy usando la función SQL. Devuelve el slot o null si Hoy está lleno. */
export async function promoteToToday(taskId: string): Promise<number | null> {
  const { data, error } = await db().rpc('promover_a_hoy', { p_task_id: taskId });
  if (error) {
    if (error.message?.includes('HOY_LLENO')) return null;
    throw error;
  }
  return data as number;
}

export function lowEnergyActive(ctx: UserCtx): boolean {
  return ctx.settings.modo_baja_energia && ctx.settings.modo_baja_energia_fecha === ctx.today;
}

export async function pickMicroTask(ctx: UserCtx): Promise<Task | null> {
  const { data } = await db().from('tasks').select('*')
    .eq('user_id', ctx.userId).eq('es_micro', true).in('estado', ['hoy', 'backlog'])
    .order('estado', { ascending: false }) // 'hoy' antes que 'backlog'
    .order('urgencia', { ascending: false })
    .order('created_at', { ascending: true })
    .limit(1);
  return ((data ?? [])[0] as Task) ?? null;
}
