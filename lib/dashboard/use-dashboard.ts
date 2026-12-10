'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { isDemo } from '@/lib/demo';
import { localDate } from '@/lib/dates';
import { demoApi } from './demo-api';
import { supabaseApi } from './supabase-api';
import type { DashboardApi, DashboardData, DashTask } from './types';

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
  return { today, slots, hoyLleno: pendientes.length >= MAX_HOY, hechasHoy, esperando, backlog, lowEnergy, micro };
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
