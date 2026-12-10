'use client';
import { useState } from 'react';
import { Check, ChevronDown, Timer } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { DashTask, Project } from '@/lib/dashboard/types';
import { getApi, MAX_HOY } from '@/lib/dashboard/use-dashboard';
import { useFocus } from './focus';

const VALIDACIONES = ['Una menos.', 'Bien ahí.', 'Eso ya no ocupa espacio en tu cabeza.', 'Buen avance.', 'Ese impulso cuenta.'];

function TodayCard({ task, defaultMinutes, project }: { task: DashTask; defaultMinutes: number; project?: Project | null }) {
  const focus = useFocus();
  const [busy, setBusy] = useState(false);
  const done = task.estado === 'hecha';
  const activo = focus.state?.taskId === task.id;

  async function complete() {
    setBusy(true);
    try {
      await getApi().completeTask(task.id);
      if (activo) focus.stop();
      toast.success(`✓ ${VALIDACIONES[Math.floor(Math.random() * VALIDACIONES.length)]}`);
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  }

  async function postpone() {
    setBusy(true);
    try {
      await getApi().postponeTask(task.id);
      toast('Volvió a la matriz. El lugar quedó libre, sin culpa.');
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  }

  return (
    <div className={cn('flex flex-col rounded-xl border bg-card p-4 transition-opacity', done && 'opacity-55', activo && 'ring-1 ring-primary/60')}>
      <div className="flex items-start gap-3">
        <button
          onClick={complete}
          disabled={done || busy}
          aria-label={done ? 'Hecha' : 'Marcar como hecha'}
          className={cn(
            'mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full border-2 transition-colors',
            done ? 'border-primary bg-primary text-primary-foreground' : 'border-muted-foreground/40 hover:border-primary',
          )}
        >
          {done ? <Check className="size-3.5" strokeWidth={3} /> : <span className="text-xs text-muted-foreground">{task.hoy_slot}</span>}
        </button>
        <div className="min-w-0 flex-1">
          <p className={cn('font-medium leading-snug', done && 'line-through')}>{task.titulo}</p>
          <div className="mt-1 flex flex-wrap items-center gap-1.5">
            {project && (
              <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                <span className="size-1.5 rounded-full" style={{ background: project.color }} />{project.nombre}
              </span>
            )}
            {task.urgencia === 'alta' && !done && <Badge variant="warning">urgente</Badge>}
          </div>
        </div>
      </div>

      {!done && task.primer_paso && (
        <div className="mt-3 rounded-lg bg-primary/10 px-3 py-2.5">
          <p className="text-[11px] font-medium uppercase tracking-wide text-primary">Paso 1 · menos de 5 min</p>
          <p className="mt-0.5 text-[15px] leading-snug">{task.primer_paso}</p>
        </div>
      )}

      {!done && (
        <div className="mt-auto flex flex-wrap items-center gap-1.5 pt-3">
          {[25].map((m) => (
            <Button
              key={m}
              size="sm"
              variant={m === defaultMinutes ? 'secondary' : 'ghost'}
              onClick={() => focus.start(task.id, task.titulo, m)}
              disabled={activo}
            >
              <Timer /> {m} min
            </Button>
          ))}
          <Button size="sm" variant="ghost" className="ml-auto text-muted-foreground" onClick={postpone} disabled={busy}>
            Posponer
          </Button>
        </div>
      )}
      {done && task.focus_minutos_total > 0 && (
        <p className="mt-2 text-xs text-muted-foreground">{task.focus_minutos_total} min de foco</p>
      )}
    </div>
  );
}

/** Las hechas de hoy: no ocupan lugar, pero se ven (dopamina). */
function DoneToday({ tasks }: { tasks: DashTask[] }) {
  const minutos = tasks.reduce((acc, t) => acc + t.focus_minutos_total, 0);
  return (
    <div className="mt-1">
      <p className="mb-2 flex items-center gap-2 text-sm text-primary">
        <Check className="size-4" strokeWidth={3} />
        {tasks.length === 1 ? '1 hecha hoy' : `${tasks.length} hechas hoy`}
        {minutos > 0 && <span className="text-muted-foreground">· {minutos} min de foco</span>}
      </p>
      <ul className="flex flex-col gap-1">
        {tasks.map((t) => (
          <li key={t.id} className="truncate text-sm text-muted-foreground line-through decoration-muted-foreground/50">
            {t.titulo}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function TodayColumn({ slots, hechas, defaultMinutes, projects = [] }: {
  slots: (DashTask | null)[]; hechas: DashTask[]; defaultMinutes: number; projects?: Project[];
}) {
  const pendientes = slots.filter(Boolean).length;
  const byId = new Map(projects.map((p) => [p.id, p]));
  return (
    <section aria-labelledby="hoy-title" className="flex flex-col gap-3">
      <header className="flex items-baseline gap-2">
        <h2 id="hoy-title" className="text-lg font-semibold">Musts de hoy</h2>
        <span className="text-sm text-muted-foreground tabular-nums" title="Pendientes a la vez (máximo 3)">
          {pendientes} de {MAX_HOY}
        </span>
      </header>
      {pendientes === 0 && hechas.length > 0 && (
        <p className="rounded-lg bg-primary/10 px-3 py-2 text-sm text-primary">
          Terminaste tus Musts. 🌿 Si te provoca, sube otra de la matriz; si no, descansa.
        </p>
      )}
      <div className="grid gap-3 md:grid-cols-3">
        {slots.map((t, i) =>
          t ? (
            <TodayCard key={t.id} task={t} defaultMinutes={defaultMinutes} project={t.project_id ? byId.get(t.project_id) : null} />
          ) : (
            <div key={`libre-${i}`} className="flex min-h-28 items-center justify-center gap-2 rounded-xl border border-dashed p-4 text-center text-sm text-muted-foreground">
              <ChevronDown className="size-4 shrink-0 rotate-180 opacity-60" />
              Lugar {i + 1} libre: sube 1 de &quot;Urgente e importante&quot;
            </div>
          ),
        )}
      </div>
      {hechas.length > 0 && <DoneToday tasks={hechas} />}
    </section>
  );
}
