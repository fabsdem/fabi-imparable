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

  const derived = useMemo(() => {
    if (!data) return null;
    const today = localDate(data.settings.timezone);
    const hoy = data.tasks
      .filter((t) => t.hoy_fecha === today && (t.estado === 'hoy' || t.estado === 'hecha'))
      .sort((a, b) => (a.hoy_slot ?? 0) - (b.hoy_slot ?? 0));
    const slots: (DashTask | null)[] = [1, 2, 3].map((s) => hoy.find((t) => t.hoy_slot === s) ?? null);
    const esperando = data.tasks
      .filter((t) => t.estado === 'esperando')
      .sort((a, b) => daysSince(b.esperando_desde) - daysSince(a.esperando_desde));
    // Lo que quedó en Hoy de días anteriores aparece arriba del backlog, sin etiqueta de "atrasado"
    const deAyer = data.tasks.filter((t) => t.estado === 'hoy' && t.hoy_fecha !== today);
    const backlog = [...deAyer, ...data.tasks.filter((t) => t.estado === 'backlog')];
    const lowEnergy = data.settings.modo_baja_energia && data.settings.modo_baja_energia_fecha === today;
    const micro = [...hoy.filter((t) => t.estado === 'hoy'), ...backlog].find((t) => t.es_micro) ?? null;
    return { today, slots, hoyLleno: hoy.length >= MAX_HOY, hechasHoy: hoy.filter((t) => t.estado === 'hecha').length, esperando, backlog, lowEnergy, micro };
  }, [data]);

  return { api, data, derived, error, reload };
}
