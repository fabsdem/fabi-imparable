'use client';
import Link from 'next/link';
import { Plus } from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import type { Area, Importancia } from '@/lib/dashboard/types';
import { getApi, type ProjectSummary } from '@/lib/dashboard/use-dashboard';

const SIGUIENTE: Record<Importancia, Importancia> = { alta: 'media', media: 'baja', baja: 'alta' };
const ESTILO: Record<Importancia, string> = {
  alta: 'bg-rose-500/15 text-rose-300',
  media: 'bg-amber-500/15 text-amber-300',
  baja: 'bg-muted text-muted-foreground',
};
const NOMBRE: Record<Importancia, string> = { alta: 'Alta', media: 'Media', baja: 'Baja' };

function hace(dias: number, iso?: string) {
  if (dias >= 1) return dias === 1 ? 'hace 1 d' : `hace ${dias} d`;
  if (!iso) return 'hoy';
  const h = Math.floor((Date.now() - new Date(iso).getTime()) / 36e5);
  return h < 1 ? 'hace un rato' : `hace ${h} h`;
}

/** Importancia que se cambia con un toque: Alta → Media → Baja → Alta. */
export function ImportanceBadge({ id, importancia }: { id: string; importancia: Importancia }) {
  async function cycle() {
    const nueva = SIGUIENTE[importancia];
    try { await getApi().updateProject(id, { importancia: nueva }); toast(`Importancia: ${NOMBRE[nueva]}.`); }
    catch (e) { toast.error((e as Error).message); }
  }
  return (
    <button
      onClick={cycle} title="Toca para cambiar la importancia"
      className={cn('shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide', ESTILO[importancia])}
    >
      {NOMBRE[importancia]}
    </button>
  );
}

function ProjectRow({ s }: { s: ProjectSummary }) {
  const p = s.project;
  return (
    <li className="flex flex-col gap-1 border-t px-4 py-3 first:border-t-0">
      <div className="flex items-center gap-2">
        <ImportanceBadge id={p.id} importancia={s.importancia} />
        <Link href={`/proyectos/${p.id}`} className="min-w-0 flex-1 truncate font-medium hover:underline">{p.nombre}</Link>
        <span
          className={cn('shrink-0 rounded-full bg-muted px-2 py-0.5 text-[11px]', s.quieto ? 'text-warning' : 'text-muted-foreground')}
          title="Último movimiento"
        >
          {s.quieto ? `quieto ${s.diasQuieto} d` : hace(s.diasQuieto, p.ultimo_movimiento_at)}
        </span>
      </div>
      {s.abiertas + s.hechas + s.esperando > 0 && (
        <div className="h-1 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={s.avance} aria-valuemin={0} aria-valuemax={100} aria-label="Avance">
          <div className="h-full rounded-full bg-primary" style={{ width: `${Math.max(s.avance, 3)}%` }} />
        </div>
      )}
      {s.esperando > 0 && (
        <p className="text-xs text-muted-foreground">
          ⏳ {s.esperando} esperando respuesta{s.respondieron > 0 && <span className="text-primary"> · {s.respondieron} respondió</span>}
        </p>
      )}
      <Link href={`/proyectos/${p.id}`} className="text-sm text-muted-foreground hover:text-foreground">
        {s.siguiente ? <>→ {s.siguiente.titulo}{s.siguiente.estado === 'hoy' && <span className="text-primary"> · en Musts</span>}</> : <span className="text-warning">→ Elige un siguiente paso</span>}
      </Link>
    </li>
  );
}

const AREAS: { id: Area; titulo: string }[] = [
  { id: 'trabajo', titulo: 'Trabajo · CREX' },
  { id: 'personal', titulo: 'Personal' },
];

export function ProjectsPanel({ proyectos, footer = true }: { proyectos: Record<Area, ProjectSummary[]>; footer?: boolean }) {
  const vacio = !proyectos.trabajo.length && !proyectos.personal.length;
  return (
    <section aria-labelledby="proy-title" className="flex flex-col gap-3">
      <header className="flex items-baseline gap-2">
        <h2 id="proy-title" className="text-lg font-semibold">Proyectos</h2>
        <span className="text-xs text-muted-foreground">por importancia</span>
      </header>
      <div className="rounded-xl border bg-card">
        {vacio && <p className="p-4 text-sm text-muted-foreground">Aún no tienes proyectos. Crea uno desde un mensaje o en la lista de proyectos.</p>}
        {AREAS.map((a) => proyectos[a.id].length > 0 && (
          <div key={a.id} className="border-t first:border-t-0">
            <p className="px-4 pb-1 pt-3 text-[11px] font-semibold uppercase tracking-wider text-primary">{a.titulo}</p>
            <ul>{proyectos[a.id].map((s) => <ProjectRow key={s.project.id} s={s} />)}</ul>
          </div>
        ))}
        {footer && <Link href="/proyectos" className="flex items-center gap-1.5 border-t px-4 py-3 text-sm text-muted-foreground hover:text-foreground">
          <Plus className="size-4" /> Nuevo proyecto o ver todos
        </Link>}
      </div>
    </section>
  );
}
