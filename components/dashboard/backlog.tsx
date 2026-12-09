'use client';
import { useMemo, useState } from 'react';
import { ArrowUp, ChevronDown, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { DashTask, Project } from '@/lib/dashboard/types';
import { getApi } from '@/lib/dashboard/use-dashboard';

const PAGE = 8;

function fechaCorta(iso: string) {
  return new Intl.DateTimeFormat('es', { timeZone: 'UTC', day: 'numeric', month: 'short' }).format(new Date(`${iso}T12:00:00Z`));
}

export function BacklogColumn({ tasks, projects, hoyLleno }: { tasks: DashTask[]; projects: Project[]; hoyLleno: boolean }) {
  const [open, setOpen] = useState(false);
  const [filtro, setFiltro] = useState<string | null>(null);
  const [limit, setLimit] = useState(PAGE);
  const byId = useMemo(() => new Map(projects.map((p) => [p.id, p])), [projects]);
  const conProyecto = projects.filter((p) => !p.archivado && tasks.some((t) => t.project_id === p.id));
  const visibles = tasks.filter((t) => !filtro || t.project_id === filtro);

  async function promote(t: DashTask) {
    try {
      const slot = await getApi().promoteTask(t.id);
      if (slot) toast.success(`Subió a Hoy, lugar ${slot}.`);
      else toast('Hoy ya tiene 3. Termina o pospón una primero.');
    } catch (e) { toast.error((e as Error).message); }
  }

  async function discard(t: DashTask) {
    try {
      await getApi().discardTask(t.id);
      toast('Soltado. Si era importante, volverá a aparecer.');
    } catch (e) { toast.error((e as Error).message); }
  }

  return (
    <section aria-labelledby="backlog-title" className="flex flex-col gap-3">
      <button
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="flex items-baseline justify-between text-left"
      >
        <h2 id="backlog-title" className="text-lg font-semibold">Backlog</h2>
        <span className="flex items-center gap-1 text-sm text-muted-foreground tabular-nums">
          {tasks.length} <ChevronDown className={cn('size-4 transition-transform', open && 'rotate-180')} />
        </span>
      </button>

      {!open && <p className="text-sm text-muted-foreground">Guardado y a salvo. Ábrelo solo cuando quieras elegir algo.</p>}

      {open && (
        <>
          {conProyecto.length > 0 && (
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filtrar por proyecto">
              <Button size="sm" variant={!filtro ? 'secondary' : 'ghost'} onClick={() => setFiltro(null)}>Todo</Button>
              {conProyecto.map((p) => (
                <Button key={p.id} size="sm" variant={filtro === p.id ? 'secondary' : 'ghost'} onClick={() => setFiltro(p.id)}>
                  <span className="size-2 rounded-full" style={{ background: p.color }} /> {p.nombre}
                </Button>
              ))}
            </div>
          )}
          <ul className="flex flex-col divide-y rounded-xl border bg-card">
            {visibles.slice(0, limit).map((t) => {
              const p = t.project_id ? byId.get(t.project_id) : null;
              return (
                <li key={t.id} className="group flex items-center gap-2 px-3 py-2.5">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm">{t.titulo}</p>
                    <p className="flex items-center gap-2 text-xs text-muted-foreground">
                      {p && <span className="flex items-center gap-1"><span className="size-1.5 rounded-full" style={{ background: p.color }} />{p.nombre}</span>}
                      {t.fecha_limite && <span>{fechaCorta(t.fecha_limite)}</span>}
                      {t.urgencia === 'alta' && <span className="text-warning">urgente</span>}
                      {t.origen === 'historial' && <span>del historial</span>}
                    </p>
                  </div>
                  <Button size="icon" variant="ghost" className="opacity-60 group-hover:opacity-100" onClick={() => discard(t)} aria-label="Soltar tarea" title="Soltar">
                    <Trash2 />
                  </Button>
                  <Button size="sm" variant="secondary" onClick={() => promote(t)} disabled={hoyLleno} title={hoyLleno ? 'Hoy ya tiene 3' : 'Subir a Hoy'}>
                    <ArrowUp /> Hoy
                  </Button>
                </li>
              );
            })}
            {visibles.length === 0 && <li className="px-3 py-4 text-sm text-muted-foreground">Nada por aquí.</li>}
          </ul>
          {visibles.length > limit && (
            <Button variant="ghost" size="sm" onClick={() => setLimit((l) => l + PAGE)}>Ver {Math.min(PAGE, visibles.length - limit)} más</Button>
          )}
        </>
      )}
    </section>
  );
}
