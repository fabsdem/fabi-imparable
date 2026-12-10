'use client';
import { useMemo, useState } from 'react';
import { ArrowUp, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { CUADRANTES, CUADRANTE_CORTO } from '@/lib/matrix';
import type { Cuadrante } from '@/lib/types';
import type { DashTask, Project } from '@/lib/dashboard/types';
import { getApi } from '@/lib/dashboard/use-dashboard';

const COLOR: Record<Cuadrante, string> = { ui: '#fda4af', in: '#93c5fd', un: '#fcd34d', nn: '#71717a' };
const AYUDA: Record<Cuadrante, string> = {
  ui: 'Hazlo hoy: sube 1 a tus Musts',
  in: 'Agéndalo: aquí crece tu vida',
  un: 'Rápido o pídeselo a alguien',
  nn: 'Algún día. Sin culpa',
};
const PAGE = 5;

function fechaCorta(iso: string) {
  return new Intl.DateTimeFormat('es', { timeZone: 'UTC', day: 'numeric', month: 'short' }).format(new Date(`${iso}T12:00:00Z`));
}

/** Etiqueta de proyecto que se cambia con un toque (select nativo: cómodo en el celular). */
export function ProjectTag({ task, projects }: { task: DashTask; projects: Project[] }) {
  const p = projects.find((x) => x.id === task.project_id);
  const activos = projects.filter((x) => !x.archivado);
  async function change(id: string) {
    try {
      await getApi().updateTask(task.id, { project_id: id || null });
      const nuevo = projects.find((x) => x.id === id);
      toast(nuevo ? `Movida a ${nuevo.nombre}.` : 'Quedó sin proyecto.');
    } catch (e) { toast.error((e as Error).message); }
  }
  return (
    <label className={cn(
      'relative inline-flex max-w-40 cursor-pointer items-center gap-1 rounded-md border px-1.5 py-0.5 text-[11px] hover:border-foreground/30',
      p ? 'text-muted-foreground' : 'border-dashed text-muted-foreground/70',
    )}>
      {p && <span className="size-1.5 shrink-0 rounded-full" style={{ background: p.color }} />}
      <span className="truncate">{p ? p.nombre : '+ proyecto'}</span>
      <select
        value={task.project_id ?? ''} onChange={(e) => change(e.target.value)}
        aria-label={`Proyecto de ${task.titulo}`} className="absolute inset-0 cursor-pointer opacity-0"
      >
        <option value="">Sin proyecto</option>
        <optgroup label="Trabajo · CREX">{activos.filter((x) => x.area === 'trabajo').map((x) => <option key={x.id} value={x.id}>{x.nombre}</option>)}</optgroup>
        <optgroup label="Personal">{activos.filter((x) => x.area !== 'trabajo').map((x) => <option key={x.id} value={x.id}>{x.nombre}</option>)}</optgroup>
      </select>
    </label>
  );
}

function MatrixItem({ task, projects, hoyLleno, cuadrante }: { task: DashTask; projects: Project[]; hoyLleno: boolean; cuadrante: Cuadrante }) {
  const [open, setOpen] = useState(false);

  async function promote() {
    try {
      const slot = await getApi().promoteTask(task.id);
      toast(slot ? `Subió a tus Musts, lugar ${slot}.` : 'Tus Musts ya tienen 3. Termina o pospón una primero.');
    } catch (e) { toast.error((e as Error).message); }
  }
  async function discard() {
    try { await getApi().discardTask(task.id); toast('Soltado. Si era importante, volverá a aparecer.'); }
    catch (e) { toast.error((e as Error).message); }
  }
  async function move(c: Cuadrante) {
    try { await getApi().updateTask(task.id, { cuadrante: c }); toast(`Movida a "${CUADRANTE_CORTO[c]}".`); }
    catch (e) { toast.error((e as Error).message); }
  }

  return (
    <li className="group flex flex-col gap-1 border-t py-2 first:border-t-0">
      <div className="flex items-start gap-2">
        <button onClick={() => setOpen((o) => !o)} className="min-w-0 flex-1 text-left text-sm leading-snug" aria-expanded={open}>
          {task.titulo}
        </button>
        <Button
          size="sm" variant="ghost" className="h-7 shrink-0 px-2 text-primary"
          onClick={promote} disabled={hoyLleno} title={hoyLleno ? 'Tus Musts ya tienen 3' : 'Subir a Musts de hoy'}
        >
          <ArrowUp /> Must
        </Button>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <ProjectTag task={task} projects={projects} />
        {task.fecha_limite && <span className="text-[11px] text-muted-foreground">{fechaCorta(task.fecha_limite)}</span>}
        {task.origen === 'historial' && <span className="text-[11px] text-muted-foreground">del historial</span>}
        {task.estado === 'hoy' && <span className="text-[11px] text-muted-foreground">de ayer</span>}
      </div>
      {open && (
        <div className="mt-1 flex flex-col gap-2 rounded-lg bg-muted/40 p-2">
          {task.primer_paso && <p className="text-xs"><span className="text-primary">Paso 1:</span> {task.primer_paso}</p>}
          <div className="flex flex-wrap items-center gap-1">
            <span className="text-[11px] text-muted-foreground">Mover a:</span>
            {CUADRANTES.filter((c) => c.id !== cuadrante).map((c) => (
              <Button key={c.id} size="sm" variant="outline" className="h-6 px-2 text-[11px]" onClick={() => move(c.id)}>
                <span className="size-1.5 rounded-full" style={{ background: COLOR[c.id] }} /> {CUADRANTE_CORTO[c.id]}
              </Button>
            ))}
            <Button size="sm" variant="ghost" className="ml-auto h-6 px-2 text-[11px] text-muted-foreground" onClick={discard}>
              <Trash2 /> Soltar
            </Button>
          </div>
        </div>
      )}
    </li>
  );
}

function Quadrant({ id, tasks, projects, hoyLleno }: { id: Cuadrante; tasks: DashTask[]; projects: Project[]; hoyLleno: boolean }) {
  const [limit, setLimit] = useState(PAGE);
  const q = CUADRANTES.find((c) => c.id === id)!;
  return (
    <section className="flex flex-col rounded-xl border bg-card p-4" aria-label={q.titulo}>
      <h3 className="flex items-center gap-2 text-sm font-semibold">
        <span className="size-2.5 rounded-full" style={{ background: COLOR[id] }} /> {q.titulo}
        <span className="ml-auto text-xs font-normal text-muted-foreground tabular-nums">{tasks.length || ''}</span>
      </h3>
      <p className="mb-2 text-xs text-muted-foreground">{AYUDA[id]}</p>
      {tasks.length === 0 ? (
        <p className="py-2 text-sm text-muted-foreground/70">{id === 'ui' ? 'Nada urgente. Respira.' : 'Vacío.'}</p>
      ) : (
        <ul className="flex flex-col">
          {tasks.slice(0, limit).map((t) => <MatrixItem key={t.id} task={t} projects={projects} hoyLleno={hoyLleno} cuadrante={id} />)}
        </ul>
      )}
      {tasks.length > limit && (
        <Button variant="ghost" size="sm" className="mt-1 self-start" onClick={() => setLimit((l) => l + PAGE * 2)}>
          Ver {Math.min(PAGE * 2, tasks.length - limit)} más
        </Button>
      )}
    </section>
  );
}

/** La matriz urgente/importante con todo lo que no está en Musts ni esperando a alguien. */
export function MatrixSection({ matriz, projects, hoyLleno }: { matriz: Record<Cuadrante, DashTask[]>; projects: Project[]; hoyLleno: boolean }) {
  const [filtro, setFiltro] = useState<string | null>(null);
  const filtrada = useMemo(() => {
    if (!filtro) return matriz;
    const f = (ts: DashTask[]) => ts.filter((t) => (filtro === 'sin' ? !t.project_id : t.project_id === filtro));
    return { ui: f(matriz.ui), in: f(matriz.in), un: f(matriz.un), nn: f(matriz.nn) };
  }, [matriz, filtro]);
  const total = matriz.ui.length + matriz.in.length + matriz.un.length + matriz.nn.length;
  const usados = projects.filter((p) => !p.archivado && Object.values(matriz).some((ts) => ts.some((t) => t.project_id === p.id)));

  return (
    <section aria-labelledby="matriz-title" className="flex flex-col gap-3">
      <header className="flex flex-wrap items-center gap-2">
        <h2 id="matriz-title" className="text-lg font-semibold">Todo lo demás, ordenado</h2>
        <span className="text-sm text-muted-foreground tabular-nums">{total}</span>
        {usados.length > 0 && (
          <select
            value={filtro ?? ''} onChange={(e) => setFiltro(e.target.value || null)} aria-label="Filtrar por proyecto"
            className="ml-auto h-8 rounded-md border bg-background px-2 text-xs text-muted-foreground"
          >
            <option value="">Todos los proyectos</option>
            {usados.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
            <option value="sin">Sin proyecto</option>
          </select>
        )}
      </header>
      <div className="grid gap-3 sm:grid-cols-2">
        {CUADRANTES.map((c) => <Quadrant key={c.id} id={c.id} tasks={filtrada[c.id]} projects={projects} hoyLleno={hoyLleno} />)}
      </div>
    </section>
  );
}
