'use client';
import { supabaseBrowser } from '@/lib/supabase/browser';
import { addDays, localDate } from '@/lib/dates';
import type { UserSettings } from '@/lib/types';
import { urgenciaDe } from '@/lib/matrix';
import { ApiError, type Cuenta, type DashboardApi, type DashTask, type HistoryScan, type InboxItem, type Project, type ProjectOption, type Template } from './types';

const sb = () => supabaseBrowser();

function check<T extends { error: { message: string } | null }>(r: T): T {
  if (r.error) throw new ApiError(r.error.message);
  return r;
}

/** Llama a una ruta del backend con el access token de la sesión. */
async function backend<T = Record<string, unknown>>(path: string, init: RequestInit = {}): Promise<T> {
  const { data } = await sb().auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new ApiError('Tu sesión expiró. Vuelve a entrar.');
  const res = await fetch(path, {
    ...init,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, ...(init.headers ?? {}) },
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || body.ok === false) throw new ApiError(body.error ?? `Error ${res.status}`);
  return body as T;
}

/**
 * Avisos locales: después de cada cambio hecho desde la app se recarga al instante,
 * sin esperar a Supabase Realtime (que a veces tarda o se desconecta en el celular).
 */
const locales = new Set<() => void>();
const avisar = () => locales.forEach((l) => l());

/** Métodos que solo leen: no disparan recarga. */
const SOLO_LECTURA = new Set(['load', 'subscribe', 'getQr', 'getQrLinea', 'syncWhatsApp', 'lastHistoryScan', 'loadProject', 'listTemplates', 'signOut']);

export function supabaseApi(): DashboardApi {
  const api = baseApi();
  for (const key of Object.keys(api) as (keyof DashboardApi)[]) {
    if (SOLO_LECTURA.has(key)) continue;
    const fn = api[key] as (...a: unknown[]) => Promise<unknown>;
    (api as unknown as Record<string, unknown>)[key] = async (...args: unknown[]) => {
      try { return await fn(...args); } finally { avisar(); }
    };
  }
  return api;
}

function baseApi(): DashboardApi {
  return {
    async load() {
      // getSession lee la sesión guardada en el navegador (sin ir al servidor): más rápido que getUser
      const { data: auth } = await sb().auth.getSession();
      if (!auth.session) throw new ApiError('Sin sesión');
      // Todo en una sola ronda: las hechas de "hoy" se filtran después con la zona horaria
      const desde = addDays(new Date().toISOString().slice(0, 10), -1);

      const [settingsR, projects, tasks, done, inbox, hechas, cuentas, opciones] = await Promise.all([
        sb().from('user_settings').select('*').single(),
        sb().from('projects').select('*').order('orden').order('nombre'),
        sb().from('tasks').select('*').in('estado', ['hoy', 'esperando', 'backlog']).order('created_at', { ascending: false }),
        sb().from('tasks').select('*').eq('estado', 'hecha').gte('hoy_fecha', desde),
        sb().from('incoming_messages').select('*').eq('estado', 'pendiente').order('prioridad').order('recibido_at', { ascending: false }),
        sb().from('tasks').select('project_id').eq('estado', 'hecha').not('project_id', 'is', null).limit(5000),
        sb().from('cuentas').select('*').eq('archivado', false).order('orden').order('nombre'),
        sb().from('project_opciones').select('*').neq('estado', 'descartado').order('numero'),
      ]);
      const hechasPorProyecto: Record<string, number> = {};
      for (const t of (check(hechas).data ?? []) as { project_id: string }[]) {
        hechasPorProyecto[t.project_id] = (hechasPorProyecto[t.project_id] ?? 0) + 1;
      }
      const settings = check(settingsR).data as UserSettings;
      const today = localDate(settings.timezone);
      return {
        settings,
        projects: check(projects).data as Project[],
        tasks: [...(check(tasks).data as DashTask[]), ...(check(done).data as DashTask[]).filter((t) => t.hoy_fecha === today)],
        inbox: check(inbox).data as InboxItem[],
        hechasPorProyecto,
        // Si la migración 0009 aún no se corrió, la página funciona sin cuentas
        cuentas: (cuentas.error ? [] : cuentas.data) as Cuenta[],
        opciones: (opciones.error ? [] : opciones.data) as ProjectOption[],
      };
    },

    subscribe(onChange) {
      // Nombre único: al pasar de una página a otra, el canal anterior tarda en cerrarse
      // y reutilizarlo hace que Supabase lance "cannot add postgres_changes callbacks after subscribe()".
      const channel = sb().channel(`dashboard-${crypto.randomUUID()}`)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'tasks' }, onChange)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'incoming_messages' }, onChange)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'project_opciones' }, onChange)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'projects' }, onChange)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'cuentas' }, onChange)
        .subscribe();
      locales.add(onChange);
      // Al volver a la app (cambiar de pestaña o desbloquear el celular) se recarga,
      // y mientras está abierta revisa cada 20 s por si Realtime se cayó (ej. un mensaje de WhatsApp)
      const alVolver = () => { if (document.visibilityState === 'visible') onChange(); };
      document.addEventListener('visibilitychange', alVolver);
      window.addEventListener('focus', alVolver);
      const timer = setInterval(alVolver, 20_000);
      return () => {
        sb().removeChannel(channel);
        locales.delete(onChange);
        document.removeEventListener('visibilitychange', alVolver);
        window.removeEventListener('focus', alVolver);
        clearInterval(timer);
      };
    },

    async completeTask(id) {
      // La base de datos también libera el lugar sola (migración 0004)
      check(await sb().from('tasks').update({ estado: 'hecha', hoy_slot: null, completada_at: new Date().toISOString() }).eq('id', id));
    },

    async postponeTask(id) {
      const { data } = await sb().from('tasks').select('veces_pospuesta').eq('id', id).single();
      check(await sb().from('tasks').update({
        estado: 'backlog', hoy_fecha: null, hoy_slot: null, veces_pospuesta: (data?.veces_pospuesta ?? 0) + 1,
      }).eq('id', id));
    },

    async promoteTask(id) {
      // Una tarea que quedó en Hoy de otro día se libera primero
      await sb().from('tasks').update({ estado: 'backlog', hoy_fecha: null, hoy_slot: null }).eq('id', id).eq('estado', 'hoy');
      const { data, error } = await sb().rpc('promover_a_hoy', { p_task_id: id });
      if (error) {
        if (error.message.includes('HOY_LLENO')) return null;
        throw new ApiError(error.message);
      }
      return data as number;
    },

    async discardTask(id) {
      check(await sb().from('tasks').update({ estado: 'descartada', hoy_fecha: null, hoy_slot: null }).eq('id', id));
    },

    async addFocusMinutes(id, minutes) {
      const { data } = await sb().from('tasks').select('focus_minutos_total').eq('id', id).single();
      check(await sb().from('tasks').update({ focus_minutos_total: (data?.focus_minutos_total ?? 0) + minutes }).eq('id', id));
    },

    async closeFollowup(id) {
      check(await sb().from('tasks').update({ estado: 'hecha', completada_at: new Date().toISOString() }).eq('id', id));
    },

    async remind(taskId, text) {
      await backend('/api/replies/approve', { method: 'POST', body: JSON.stringify({ action: 'remind', taskId, text }) });
    },

    async inbox(action) {
      await backend('/api/replies/approve', { method: 'POST', body: JSON.stringify(action) });
    },

    async capture(text, image, opts) {
      const r = await backend<{ confirmacion: string }>('/api/capture', {
        method: 'POST', body: JSON.stringify({ text, image, projectId: opts?.projectId ?? null, brainDrop: opts?.brainDrop }),
      });
      return r.confirmacion;
    },

    async updateTask(id, patch) {
      const row: Record<string, unknown> = { ...patch };
      // La urgencia sigue al cuadrante (el resumen de la mañana y Musts usan la urgencia)
      if (patch.cuadrante) row.urgencia = urgenciaDe(patch.cuadrante, patch.cuadrante === 'in' ? 'media' : 'baja');
      if (patch.estado === 'backlog') Object.assign(row, { hoy_fecha: null, hoy_slot: null });
      if (patch.estado === 'esperando') Object.assign(row, { hoy_fecha: null, hoy_slot: null, esperando_desde: new Date().toISOString() });
      check(await sb().from('tasks').update(row).eq('id', id));
    },

    async updateSettings(patch) {
      const { data: auth } = await sb().auth.getSession();
      check(await sb().from('user_settings').update(patch).eq('user_id', auth.session!.user.id));
    },

    async createProject(nombre, color, area, cuentaId) {
      const r = check(await sb().from('projects').insert({
        nombre, color, area: cuentaId ? 'trabajo' : area ?? 'personal', cuenta_id: cuentaId ?? null,
      }).select('id').single());
      return (r.data as { id: string }).id;
    },

    async createCuenta(nombre) {
      const { data, error } = await sb().from('cuentas').insert({ nombre: nombre.trim() }).select('id').single();
      if (error) throw new ApiError(error.code === '23505' ? 'Ya tienes una cuenta con ese nombre.' : error.message);
      return data.id as string;
    },

    async updateCuenta(id, patch) {
      check(await sb().from('cuentas').update(patch).eq('id', id));
    },

    async addCuentaTask(cuentaId, titulo) {
      check(await sb().from('tasks').insert({ cuenta_id: cuentaId, tipo: 'accion_propia', estado: 'backlog', titulo, primer_paso: titulo, origen: 'dashboard', cuadrante: 'in' }));
    },

    async setOptionDisponible(id, disponible) {
      check(await sb().from('project_opciones').update({ disponible, disponible_sugerido: null }).eq('id', id));
    },

    async updateProject(id, patch) {
      check(await sb().from('projects').update(patch).eq('id', id));
    },

    async getQr() {
      return backend<{ qrBase64: string } | { connected: true }>('/api/whatsapp/qr');
    },

    async syncWhatsApp(linea) {
      return backend<{ estado: UserSettings['wa_estado']; motivo: string | null }>(`/api/whatsapp/status${linea === 'empresa' ? '?linea=empresa' : ''}`);
    },

    async conectarEmpresa(url) {
      await backend('/api/whatsapp/empresa', { method: 'POST', body: JSON.stringify({ url }) });
    },

    async getQrLinea(linea) {
      return backend<{ qrBase64: string } | { connected: true }>(`/api/whatsapp/qr${linea === 'empresa' ? '?linea=empresa' : ''}`);
    },

    async scanHistory() {
      return backend<{ chatsRevisados: number; pendientesCreados: number }>('/api/historial', { method: 'POST' });
    },

    async lastHistoryScan() {
      const r = await backend<{ ultimo: HistoryScan | null }>('/api/historial');
      return r.ultimo;
    },

    async createProjectFromText(texto, buscar, cuentaId) {
      return backend<{ projectId: string; mensaje: string }>('/api/proyectos', { method: 'POST', body: JSON.stringify({ action: 'create', texto, buscar, cuentaId: cuentaId ?? null }) });
    },

    async loadProject(id) {
      const [p, o, t, h, c] = await Promise.all([
        sb().from('projects').select('*').eq('id', id).single(),
        sb().from('project_opciones').select('*').eq('project_id', id).order('numero'),
        sb().from('tasks').select('*').eq('project_id', id).in('estado', ['hoy', 'backlog', 'esperando']).order('created_at'),
        sb().from('tasks').select('*').eq('project_id', id).eq('estado', 'hecha').order('completada_at', { ascending: false }).limit(20),
        sb().from('cuentas').select('*').eq('archivado', false).order('orden'),
      ]);
      return {
        project: check(p).data as Project, opciones: check(o).data as ProjectOption[],
        tasks: [...(check(t).data as DashTask[]), ...(check(h).data as DashTask[])],
        cuentas: (c.error ? [] : c.data) as Cuenta[],
      };
    },

    async searchProject(id) {
      const r = await backend<{ mensaje: string }>('/api/proyectos', { method: 'POST', body: JSON.stringify({ action: 'search', projectId: id }) });
      return r.mensaje;
    },

    async contactProjectOptions(id, numeros) {
      const r = await backend<{ mensaje: string }>('/api/proyectos', { method: 'POST', body: JSON.stringify({ action: 'contact', projectId: id, numeros }) });
      return r.mensaje;
    },

    async setOptionState(id, estado) {
      check(await sb().from('project_opciones').update({ estado }).eq('id', id));
    },

    async addProjectStep(projectId, titulo, etapa) {
      check(await sb().from('tasks').insert({ project_id: projectId, tipo: 'accion_propia', estado: 'backlog', titulo, primer_paso: titulo, origen: 'dashboard', cuadrante: 'in', ...(etapa ? { etapa } : {}) }));
    },

    async listTemplates() {
      const r = check(await sb().from('plantillas_contacto').select('id, nombre, preguntas').order('nombre'));
      return (r.data ?? []) as Template[];
    },

    async saveTemplate(t) {
      const row = { nombre: t.nombre.trim(), preguntas: t.preguntas.map((p) => p.trim()).filter(Boolean).slice(0, 10) };
      const { error } = t.id
        ? await sb().from('plantillas_contacto').update(row).eq('id', t.id)
        : await sb().from('plantillas_contacto').insert(row);
      if (error) throw new ApiError(error.code === '23505' ? 'Ya tienes una plantilla con ese nombre.' : error.message);
    },

    async deleteTemplate(id) {
      check(await sb().from('plantillas_contacto').delete().eq('id', id));
    },

    async signOut() {
      await sb().auth.signOut();
      window.location.href = '/login';
    },
  };
}
