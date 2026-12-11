'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { isDemo } from '@/lib/demo';
import { localDate } from '@/lib/dates';
import { demoApi } from './demo-api';
import { supabaseApi } from './supabase-api';
import { cuadranteDe, DIAS_PROYECTO_QUIETO } from '@/lib/matrix';
import type { Cuadrante } from '@/lib/types';
import { resumenBusqueda, type ResumenBusqueda } from '@/lib/cuentas';
import type { Area, Cuenta, DashboardApi, DashboardData, DashTask, Importancia, Project } from './types';

let apiSingleton: DashboardApi | null = null;
export function getApi(): DashboardApi {
  if (!apiSingleton) apiSingleton = isDemo() ? demoApi() : supabaseApi();
  return apiSingleton;
}

export const MAX_HOY = 3;

export function daysSince(iso: string | null): number {
  if (!iso) return 0;
  return Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 864e5));
}

/** Arma las columnas a partir de los datos (función pura, se prueba en tests/). */
export function deriveColumns(data: DashboardData) {
  const today = localDate(data.settings.timezone);
  // Máximo 3 PENDIENTES a la vez: las hechas liberan su lugar y se listan aparte
  const pendientes = data.tasks.filter((t) => t.hoy_fecha === today && t.estado === 'hoy');
  const slots: (DashTask | null)[] = [1, 2, 3].map((s) => pendientes.find((t) => t.hoy_slot === s) ?? null);
  const hechasHoy = data.tasks
    .filter((t) => t.hoy_fecha === today && t.estado === 'hecha')
    .sort((a, b) => (a.completada_at ?? '').localeCompare(b.completada_at ?? ''));
  const esperando = data.tasks
    .filter((t) => t.estado === 'esperando')
    .sort((a, b) => daysSince(b.esperando_desde) - daysSince(a.esperando_desde));
  // Lo que quedó en Hoy de días anteriores aparece arriba del backlog, sin etiqueta de "atrasado"
  const deAyer = data.tasks.filter((t) => t.estado === 'hoy' && t.hoy_fecha !== today);
  const backlog = [...deAyer, ...data.tasks.filter((t) => t.estado === 'backlog')];
  const lowEnergy = data.settings.modo_baja_energia && data.settings.modo_baja_energia_fecha === today;
  const micro = [...pendientes, ...backlog].find((t) => t.es_micro) ?? null;
  return {
    today, slots, hoyLleno: pendientes.length >= MAX_HOY, hechasHoy, esperando, backlog, lowEnergy, micro,
    matriz: deriveMatrix(backlog), proyectos: deriveProjects(data), cuentas: deriveCuentas(data),
  };
}

export interface ProjectConBusqueda extends ProjectSummary { busqueda: ResumenBusqueda }

export interface CuentaSummary {
  cuenta: Cuenta;
  proyectos: ProjectConBusqueda[];
  /** Tareas directas de la cuenta (sin proyecto) que siguen abiertas */
  tareas: DashTask[];
  esperando: number;
  diasQuieto: number;
  quieto: boolean;
}

/** Busca cuándo empezó a esperar cada espacio (por su seguimiento) para el resumen de la búsqueda. */
function busquedaDe(data: DashboardData, projectId: string, now: number): ResumenBusqueda {
  const desde = new Map(data.tasks.filter((t) => t.estado === 'esperando').map((t) => [t.id, t.esperando_desde]));
  const ops = (data.opciones ?? []).filter((o) => o.project_id === projectId)
    .map((o) => ({ ...o, esperando_desde: o.task_id ? desde.get(o.task_id) ?? null : null }));
  return resumenBusqueda(ops, now);
}

/** Una tarjeta por cuenta (cliente): sus proyectos con su búsqueda de espacios, sus tareas y si lleva 7+ días quieta. */
export function deriveCuentas(data: DashboardData, now = Date.now()): { cuentas: CuentaSummary[]; sinCuenta: Record<Area, ProjectSummary[]> } {
  const resumenes = deriveProjects(data, now);
  const todos = [...resumenes.trabajo, ...resumenes.personal];
  const cuentas = (data.cuentas ?? []).filter((c) => !c.archivado).map((cuenta) => {
    const proyectos = todos.filter((s) => s.project.cuenta_id === cuenta.id)
      .map((s) => ({ ...s, busqueda: busquedaDe(data, s.project.id, now) }));
    const tareas = data.tasks.filter((t) => t.cuenta_id === cuenta.id && !t.project_id && (t.estado === 'hoy' || t.estado === 'backlog'));
    const esperando = proyectos.reduce((n, p) => n + p.esperando, 0)
      + data.tasks.filter((t) => t.cuenta_id === cuenta.id && !t.project_id && t.estado === 'esperando').length;
    const diasQuieto = Math.max(0, Math.floor((now - new Date(cuenta.ultimo_movimiento_at).getTime()) / 864e5));
    return { cuenta, proyectos, tareas, esperando, diasQuieto, quieto: diasQuieto >= DIAS_PROYECTO_QUIETO };
  });
  const sinCuenta: Record<Area, ProjectSummary[]> = {
    trabajo: resumenes.trabajo.filter((s) => !s.project.cuenta_id),
    personal: resumenes.personal.filter((s) => !s.project.cuenta_id),
  };
  return { cuentas, sinCuenta };
}

const ORDEN_CUADRANTE: Record<Cuadrante, number> = { ui: 0, in: 1, un: 2, nn: 3 };

/** Reparte el backlog en los 4 cuadrantes: lo que vence antes va arriba. */
export function deriveMatrix(backlog: DashTask[]): Record<Cuadrante, DashTask[]> {
  const m: Record<Cuadrante, DashTask[]> = { ui: [], in: [], un: [], nn: [] };
  for (const t of backlog) m[cuadranteDe(t)].push(t);
  for (const k of Object.keys(m) as Cuadrante[]) {
    m[k].sort((a, b) => (a.fecha_limite ?? '9999').localeCompare(b.fecha_limite ?? '9999') || b.created_at.localeCompare(a.created_at));
  }
  return m;
}

export interface ProjectSummary {
  project: Project;
  area: Area;
  importancia: Importancia;
  abiertas: number;
  hechas: number;
  /** 0 a 100 */
  avance: number;
  esperando: number;
  respondieron: number;
  siguiente: DashTask | null;
  diasQuieto: number;
  quieto: boolean;
}

const ORDEN_IMPORTANCIA: Record<Importancia, number> = { alta: 0, media: 1, baja: 2 };

/** Un resumen por proyecto: avance, siguiente paso único y si lleva 7+ días quieto. Trabajo y Personal, por importancia. */
export function deriveProjects(data: DashboardData, now = Date.now()): Record<Area, ProjectSummary[]> {
  const out: Record<Area, ProjectSummary[]> = { trabajo: [], personal: [] };
  for (const p of data.projects) {
    if (p.archivado) continue;
    const mias = data.tasks.filter((t) => t.project_id === p.id);
    const abiertas = mias.filter((t) => t.estado === 'hoy' || t.estado === 'backlog');
    const esperando = mias.filter((t) => t.estado === 'esperando');
    const hechas = data.hechasPorProyecto?.[p.id] ?? 0;
    const total = abiertas.length + esperando.length + hechas;
    // El siguiente paso: lo que está en Musts primero; luego por cuadrante y lo más antiguo
    const siguiente = [...abiertas].sort((a, b) =>
      (a.estado === 'hoy' ? 0 : 1) - (b.estado === 'hoy' ? 0 : 1)
      || ORDEN_CUADRANTE[cuadranteDe(a)] - ORDEN_CUADRANTE[cuadranteDe(b)]
      || a.created_at.localeCompare(b.created_at))[0] ?? null;
    const mov = p.ultimo_movimiento_at ? new Date(p.ultimo_movimiento_at).getTime() : now;
    const diasQuieto = Math.max(0, Math.floor((now - mov) / 864e5));
    out[p.area ?? 'personal'].push({
      project: p, area: p.area ?? 'personal', importancia: p.importancia ?? 'media',
      abiertas: abiertas.length, hechas, avance: total ? Math.round((hechas / total) * 100) : 0,
      esperando: esperando.length, respondieron: esperando.filter((t) => t.contacto_respondio_at).length,
      siguiente, diasQuieto, quieto: diasQuieto >= DIAS_PROYECTO_QUIETO,
    });
  }
  for (const a of ['trabajo', 'personal'] as Area[]) {
    out[a].sort((x, y) => ORDEN_IMPORTANCIA[x.importancia] - ORDEN_IMPORTANCIA[y.importancia] || x.diasQuieto - y.diasQuieto);
  }
  return out;
}

/** Carga los datos, escucha cambios en vivo y deriva las columnas. */
export function useDashboard() {
  const api = getApi();
  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const reload = useCallback(async () => {
    try {
      setData(await api.load());
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [api]);

  useEffect(() => {
    reload();
    // Varios cambios seguidos (p. ej. promover) se agrupan en una sola recarga
    const unsub = api.subscribe(() => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(reload, 150);
    });
    return unsub;
  }, [api, reload]);

  const derived = useMemo(() => (data ? deriveColumns(data) : null), [data]);

  return { api, data, derived, error, reload };
}
