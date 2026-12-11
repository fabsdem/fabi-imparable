'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { ArrowLeft, Loader2, Pencil, Plus, Search, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { ImportanceBadge } from '@/components/dashboard/projects-panel';
import { hace } from '@/components/dashboard/cuentas';
import { WaitingColumn } from '@/components/dashboard/waiting';
import { TasksTable } from '@/components/projects/project-detail';
import { cn } from '@/lib/utils';
import { lineaResumen } from '@/lib/cuentas';
import { tagOf } from '@/lib/matrix';
import { useDashboard } from '@/lib/dashboard/use-dashboard';

const COLORES = ['#7dd3c0', '#c4b5fd', '#fcd34d', '#fda4af', '#93c5fd', '#a1a1aa'];

/** Nuevo proyecto dentro de la cuenta: con un nombre, o pegando el mensaje del cliente (la IA arma la ficha). */
function NuevoProyecto({ cuentaId, count }: { cuentaId: string; count: number }) {
  const { api } = useDashboard();
  const router = useRouter();
  const [nombre, setNombre] = useState('');
  const [mensaje, setMensaje] = useState('');
  const [desdeMensaje, setDesdeMensaje] = useState(false);
  const [buscar, setBuscar] = useState(false);
  const [busy, setBusy] = useState(false);

  async function crearSimple(e: React.FormEvent) {
    e.preventDefault();
    if (nombre.trim().length < 2) return;
    setBusy(true);
    try { const id = await api.createProject(nombre.trim(), COLORES[count % COLORES.length], 'trabajo', cuentaId); router.push(`/proyectos/${id}`); }
    catch (err) { toast.error((err as Error).message); setBusy(false); }
  }
  async function crearDesdeMensaje() {
    setBusy(true);
    try { const r = await api.createProjectFromText(mensaje.trim(), buscar, cuentaId); router.push(`/proyectos/${r.projectId}`); }
    catch (err) { toast.error((err as Error).message); setBusy(false); }
  }

  return (
    <div className="flex flex-col gap-2 rounded-xl border bg-card p-4">
      <form onSubmit={crearSimple} className="flex gap-2">
        <Input value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder="Nuevo proyecto, ej.: Bodega 2,000 m2 aeropuerto" aria-label="Nombre del proyecto" maxLength={60} disabled={busy} />
        <Button type="submit" variant="secondary" disabled={busy || nombre.trim().length < 2}><Plus /> Crear</Button>
      </form>
      {!desdeMensaje ? (
        <Button size="sm" variant="link" className="self-start px-0" onClick={() => setDesdeMensaje(true)}>o pega el mensaje del cliente y la IA arma la ficha</Button>
      ) : (
        <div className="flex flex-col gap-2">
          <Textarea value={mensaje} onChange={(e) => setMensaje(e.target.value)} rows={3} disabled={busy}
            placeholder='Ej.: "Necesitamos una bodega de 2,000 m2 cerca del aeropuerto para marzo"' aria-label="Mensaje del cliente" />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Switch id="buscar-c" checked={buscar} onCheckedChange={setBuscar} disabled={busy} />
              <Label htmlFor="buscar-c">Buscar espacios en internet</Label>
            </div>
            <Button onClick={crearDesdeMensaje} disabled={busy || mensaje.trim().length < 5}>
              {busy ? <Loader2 className="animate-spin" /> : buscar ? <Search /> : <Sparkles />} {busy ? 'Creando…' : 'Crear proyecto'}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

export function CuentaDetailPage({ id }: { id: string }) {
  const { api, data, derived, reload } = useDashboard();
  const [editando, setEditando] = useState(false);
  const [nombre, setNombre] = useState('');

  if (!data || !derived) {
    return <div className="flex h-dvh items-center justify-center"><Loader2 className="size-5 animate-spin text-muted-foreground" /></div>;
  }
  const s = derived.cuentas.cuentas.find((x) => x.cuenta.id === id);
  if (!s) return <p className="p-8 text-center text-muted-foreground">No encontré esa cuenta. <Link href="/" className="underline">Volver</Link></p>;
  const c = s.cuenta;
  const projectIds = new Set(s.proyectos.map((p) => p.project.id));
  const tareasCuenta = data.tasks.filter((t) => t.cuenta_id === id && !t.project_id && t.estado !== 'esperando');
  const esperando = data.tasks.filter((t) => t.estado === 'esperando' && ((t.project_id && projectIds.has(t.project_id)) || (!t.project_id && t.cuenta_id === id)));

  async function renombrar(e: React.FormEvent) {
    e.preventDefault();
    if (nombre.trim().length < 2) return;
    try { await api.updateCuenta(id, { nombre: nombre.trim() }); setEditando(false); } catch (err) { toast.error((err as Error).message); }
  }

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6 px-4 pb-24 pt-6">
      <header className="flex items-start gap-2">
        <Button asChild size="icon" variant="ghost" aria-label="Volver"><Link href="/"><ArrowLeft /></Link></Button>
        <div className="min-w-0 flex-1">
          {editando ? (
            <form onSubmit={renombrar} className="flex gap-2">
              <Input autoFocus value={nombre} onChange={(e) => setNombre(e.target.value)} aria-label="Nombre de la cuenta" maxLength={60} />
              <Button type="submit" size="sm">Guardar</Button>
            </form>
          ) : (
            <h1 className="flex items-center gap-2 text-xl font-semibold">
              <span className="size-2.5 shrink-0 rounded-full" style={{ background: c.color }} /> {c.nombre}
              <Button size="icon" variant="ghost" className="size-7 text-muted-foreground" aria-label="Cambiar nombre" onClick={() => { setNombre(c.nombre); setEditando(true); }}><Pencil /></Button>
            </h1>
          )}
          <p className={cn('text-xs', s.quieto ? 'text-warning' : 'text-muted-foreground')}>
            Último movimiento: {hace(s.diasQuieto, c.ultimo_movimiento_at)} · En WhatsApp: &quot;{tagOf(c.nombre)} mandar propuesta&quot;
          </p>
        </div>
      </header>

      <section aria-labelledby="cp-title" className="flex flex-col gap-2">
        <h2 id="cp-title" className="text-lg font-semibold">Proyectos <span className="text-sm font-normal text-muted-foreground">{s.proyectos.length}</span></h2>
        {s.proyectos.length > 0 && (
          <ul className="flex flex-col divide-y rounded-xl border bg-card">
            {s.proyectos.map((p) => {
              const linea = lineaResumen(p.busqueda);
              return (
                <li key={p.project.id} className="flex flex-col gap-1 px-4 py-3">
                  <div className="flex items-center gap-2">
                    <ImportanceBadge id={p.project.id} importancia={p.importancia} />
                    <Link href={`/proyectos/${p.project.id}`} className="min-w-0 flex-1 truncate font-medium hover:underline">{p.project.nombre}</Link>
                    <span className={cn('shrink-0 text-[11px]', p.quieto ? 'text-warning' : 'text-muted-foreground')}>{p.quieto ? `quieto ${p.diasQuieto} d` : hace(p.diasQuieto, p.project.ultimo_movimiento_at)}</span>
                  </div>
                  {linea && <p className="text-xs text-muted-foreground">Búsqueda: {linea}</p>}
                  <Link href={`/proyectos/${p.project.id}`} className="text-sm text-muted-foreground hover:text-foreground">
                    {p.siguiente ? `→ ${p.siguiente.titulo}` : <span className="text-warning">→ Elige un siguiente paso</span>}
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
        <NuevoProyecto cuentaId={id} count={data.projects.length} />
      </section>

      <TasksTable
        titulo="Tareas de la cuenta" tasks={tareasCuenta} onChanged={reload}
        onAdd={(titulo) => api.addCuentaTask(id, titulo)}
        placeholder="Algo de la cuenta que no es de un proyecto (ej. llamar para presentarme)"
      />

      {esperando.length > 0 && <WaitingColumn tasks={esperando} />}
    </div>
  );
}
