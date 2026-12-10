import { describe, expect, it } from 'vitest';
import { localDate } from '@/lib/dates';
import { deriveColumns } from '@/lib/dashboard/use-dashboard';
import type { DashboardData, DashTask } from '@/lib/dashboard/types';

const tz = 'America/Bogota';
const today = localDate(tz);
let n = 0;
const t = (p: Partial<DashTask>) => ({
  id: `t${++n}`, titulo: `T${n}`, estado: 'backlog', hoy_fecha: null, hoy_slot: null, es_micro: false,
  esperando_desde: null, completada_at: null, focus_minutos_total: 0, ...p,
}) as DashTask;
const data = (tasks: DashTask[]) => ({ settings: { timezone: tz, modo_baja_energia: false }, projects: [], inbox: [], tasks }) as unknown as DashboardData;

describe('Hoy: máximo 3 pendientes a la vez', () => {
  it('las hechas no ocupan lugar y se listan aparte', () => {
    const d = deriveColumns(data([
      t({ estado: 'hecha', hoy_fecha: today, completada_at: '2026-12-09T10:00:00Z' }),
      t({ estado: 'hecha', hoy_fecha: today, completada_at: '2026-12-09T11:00:00Z' }),
      t({ estado: 'hecha', hoy_fecha: today, completada_at: '2026-12-09T12:00:00Z' }),
      t({ estado: 'hoy', hoy_fecha: today, hoy_slot: 1 }),
    ]));
    expect(d.hechasHoy).toHaveLength(3);
    expect(d.slots.filter(Boolean)).toHaveLength(1);
    expect(d.hoyLleno).toBe(false); // con 3 hechas todavía se puede subir otra
  });

  it('con 3 pendientes, Hoy está lleno', () => {
    const d = deriveColumns(data([1, 2, 3].map((s) => t({ estado: 'hoy', hoy_fecha: today, hoy_slot: s }))));
    expect(d.hoyLleno).toBe(true);
  });

  it('las hechas de otros días no aparecen', () => {
    const d = deriveColumns(data([t({ estado: 'hecha', hoy_fecha: '2020-01-01' })]));
    expect(d.hechasHoy).toHaveLength(0);
  });
});
