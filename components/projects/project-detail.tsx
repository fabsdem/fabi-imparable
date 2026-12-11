'use client';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, ArrowUp, Bell, Check, Copy, ExternalLink, Loader2, MessageSquarePlus, Phone, Plus, Search } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import { cn } from '@/lib/utils';
import type { Area, Cuenta, DashTask, OpcionEstado, Project, ProjectDetail, ProjectOption } from '@/lib/dashboard/types';
import { daysSince, getApi } from '@/lib/dashboard/use-dashboard';
import { CUADRANTES, CUADRANTE_CORTO, cuadranteDe, tagOf } from '@/lib/matrix';
import { paraPresentacion, textoPresentacion, type Disponible } from '@/lib/cuentas';
import type { Cuadrante } from '@/lib/types';
import { ImportanceBadge } from '@/components/dashboard/projects-panel';

type EstadoTabla = 'backlog' | 'hoy' | 'esperando' | 'hecha';
const ESTADOS_TAREA: { value: EstadoTabla; label: string }[] = [
  { value: 'backlog', label: 'Por hacer' },
  { value: 'hoy', label: 'En Musts de hoy' },
  { value: 'esperando', label: 'Esperando a alguien' },
  { value: 'hecha', label: 'Hecha' },
];
const ORDEN_TAREA: Record<string, number> = { hoy: 0, backlog: 1, esperando: 2, hecha: 3 };

/** Fila de la tabla del proyecto: tarea · estado · cuadrante · fecha (todo se cambia con un toque). */
function TaskRow({ t, onChanged }: { t: DashTask; onChanged: () => void }) {
  const api = getApi();
  const hecha = t.estado === 'hecha';

  async function estado(v: EstadoTabla) {
    try {
      if (v === 'hecha') { await api.completeTask(t.id); toast.success('¡Hecha! Un paso menos.'); }
      else if (v === 'hoy') {
        const slot = await api.promoteTask(t.id);
        toast(slot ? `Subió a tus Musts, lugar ${slot}.` : 'Tus Musts ya tienen 3. Termina o pospón una primero.');
      } else await api.updateTask(t.id, { estado: v });
      onChanged();
    } catch (e) { toast.error((e as Error).message); }
  }
  async function patch(p: Parameters<typeof api.updateTask>[1]) {
    try { await api.updateTask(t.id, p); onChanged(); } catch (e) { toast.error((e as Error).message); }
  }

  return (
    <tr className={cn('border-t align-top', hecha && 'opacity-55')}>
      <td className="py-2 pl-4 pr-2">
        <p className={cn('text-sm leading-snug', hecha && 'line-through')}>{t.titulo}</p>
        {t.estado === 'esperando' && (
          <p className="text-xs text-muted-foreground">
            ⏳ {t.contacto_nombre ?? 'esperando'} · {daysSince(t.esperando_desde) === 0 ? 'hoy' : `${daysSince(t.esperando_desde)} d`}
            {t.contacto_respondio_at && <span className="text-primary"> · respondió</span>}
          </p>
        )}
      </td>
      <td className="px-1 py-1.5">
        <NativeSelect value={t.estado} onChange={(e) => estado(e.target.value as EstadoTabla)} aria-label={`Estado de ${t.titulo}`} className="h-8 w-full min-w-28 px-2 text-xs" disabled={hecha}>
          {ESTADOS_TAREA.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
        </NativeSelect>
      </td>
      <td className="px-1 py-1.5">
        <NativeSelect value={cuadranteDe(t)} onChange={(e) => patch({ cuadrante: e.target.value as Cuadrante })} aria-label={`Importancia de ${t.titulo}`} className="h-8 w-full min-w-28 px-2 text-xs" disabled={hecha}>
          {CUADRANTES.map((c) => <option key={c.id} value={c.id}>{CUADRANTE_CORTO[c.id]}</option>)}
        </NativeSelect>
      </td>
      <td className="py-1.5 pl-1 pr-4">
        <input
          type="date" value={t.fecha_limite ?? ''} onChange={(e) => patch({ fecha_limite: e.target.value || null })}
          aria-label={`Fecha de ${t.titulo}`} disabled={hecha}
          className="h-8 w-full min-w-32 rounded-md border bg-background px-2 text-xs text-muted-foreground [color-scheme:dark]"
        />
      </td>
    </tr>
  );
}

export function TasksTable({ tasks, onAdd, onChanged, hint, titulo = 'Tareas', placeholder = 'Agregar tarea (algo de menos de 5 minutos)' }: {
  tasks: DashTask[]; onAdd: (titulo: string) => Promise<void>; onChanged: () => void; hint?: React.ReactNode; titulo?: string; placeholder?: string;
}) {
  const [nueva, setNueva] = useState('');
  const [verHechas, setVerHechas] = useState(false);
  const abiertas = tasks.filter((t) => t.estado !== 'hecha')
    .sort((a, b) => ORDEN_TAREA[a.estado] - ORDEN_TAREA[b.estado] || a.created_at.localeCompare(b.created_at));
  const hechas = tasks.filter((t) => t.estado === 'hecha');

  async function agregar(e: React.FormEvent) {
    e.preventDefault();
    if (!nueva.trim()) return;
    try { await onAdd(nueva.trim()); setNueva(''); onChanged(); } catch (err) { toast.error((err as Error).message); }
  }

  return (
    <section aria-labelledby="tareas-title" className="flex flex-col gap-2">
      <h2 id="tareas-title" className="text-lg font-semibold">
        {titulo} <span className="text-sm font-normal text-muted-foreground tabular-nums">{abiertas.length}{hechas.length > 0 && ` · ${hechas.length} hechas`}</span>
      </h2>
      <div className="overflow-x-auto rounded-xl border bg-card">
        <table className="w-full min-w-[34rem] text-left">
          <thead className="text-[11px] uppercase tracking-wide text-muted-foreground">
            <tr>
              <th className="py-2 pl-4 pr-2 font-medium">Tarea</th>
              <th className="px-1 py-2 font-medium">Estado</th>
              <th className="px-1 py-2 font-medium">Matriz</th>
              <th className="py-2 pl-1 pr-4 font-medium">Fecha</th>
            </tr>
          </thead>
          <tbody>
            {abiertas.map((t) => <TaskRow key={t.id} t={t} onChanged={onChanged} />)}
            {verHechas && hechas.map((t) => <TaskRow key={t.id} t={t} onChanged={onChanged} />)}
            {abiertas.length === 0 && !verHechas && (
              <tr className="border-t"><td colSpan={4} className="px-4 py-3 text-sm text-muted-foreground">Sin tareas abiertas.</td></tr>
            )}
          </tbody>
        </table>
        <form onSubmit={agregar} className="flex gap-2 border-t p-2">
          <Input value={nueva} onChange={(e) => setNueva(e.target.value)} placeholder={placeholder} aria-label={`Nueva tarea: ${titulo}`} maxLength={200} className="h-9 border-0 bg-transparent" />
          <Button type="submit" size="sm" variant="secondary" disabled={!nueva.trim()}><Plus /> Agregar</Button>
        </form>
      </div>
      {hechas.length > 0 && (
        <Button size="sm" variant="link" className="self-start px-0" onClick={() => setVerHechas((v) => !v)}>
          {verHechas ? 'Ocultar hechas' : `Ver hechas (${hechas.length})`}
        </Button>
      )}
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </section>
  );
}

function CuentaSelect({ p, cuentas }: { p: Project; cuentas: Cuenta[] }) {
  if (!cuentas.length) return null;
  async function change(id: string) {
    try {
      await getApi().updateProject(p.id, { cuenta_id: id || null, ...(id ? { area: 'trabajo' as const } : {}) });
      toast(id ? `Ahora es de ${cuentas.find((c) => c.id === id)?.nombre}.` : 'Quedó sin cuenta.');
    } catch (e) { toast.error((e as Error).message); }
  }
  return (
    <NativeSelect value={p.cuenta_id ?? ''} onChange={(e) => change(e.target.value)} aria-label="Cuenta" className="h-7 w-auto px-2 text-xs">
      <option value="">Sin cuenta</option>
      {cuentas.map((c) => <option key={c.id} value={c.id}>Cuenta: {c.nombre}</option>)}
    </NativeSelect>
  );
}

function AreaSelect({ p }: { p: Project }) {
  async function change(area: Area) {
    try { await getApi().updateProject(p.id, { area }); toast(area === 'trabajo' ? 'Movido a Trabajo · CREX.' : 'Movido a Personal.'); }
    catch (e) { toast.error((e as Error).message); }
  }
  return (
    <NativeSelect value={p.area ?? 'personal'} onChange={(e) => change(e.target.value as Area)} aria-label="Área" className="h-7 w-auto px-2 text-xs">
      <option value="trabajo">Trabajo · CREX</option>
      <option value="personal">Personal</option>
    </NativeSelect>
  );
}

const ESTADOS: { value: OpcionEstado; label: string }[] = [
  { value: 'por_contactar', label: 'Por contactar' },
  { value: 'esperando', label: 'Esperando respuesta' },
  { value: 'interesa', label: 'Interesa' },
  { value: 'descartado', label: 'Descartado' },
];
const ORDEN: Record<OpcionEstado, number> = { interesa: 0, esperando: 1, por_contactar: 2, descartado: 3 };

const DISPONIBLE: { value: Disponible; label: string }[] = [
  { value: 'sin_confirmar', label: 'Disponible: sin confirmar' },
  { value: 'si', label: 'Disponible: sí' },
  { value: 'no', label: 'Disponible: no' },
];

function OptionRow({ o, projectId, espera }: { o: ProjectOption; projectId: string; espera?: DashTask | null }) {
  const [busy, setBusy] = useState(false);
  const api = getApi();
  const dias = espera && !o.respondio_at ? daysSince(espera.esperando_desde) : null;

  async function disponible(v: Disponible) {
    try { await api.setOptionDisponible(o.id, v); toast(v === 'si' ? 'Marcado como disponible.' : v === 'no' ? 'Marcado como no disponible.' : 'Sin confirmar.'); }
    catch (e) { toast.error((e as Error).message); }
  }
  async function recordar() {
    if (!espera) return;
    const texto = espera.recordatorio_borrador ?? 'Hola, ¿me confirmas si el espacio sigue disponible? ¡Gracias!';
    setBusy(true);
    try { await api.remind(espera.id, texto); toast.success(`Recordatorio enviado a ${o.contacto_nombre ?? 'el broker'}.`); }
    catch (e) { toast.error((e as Error).message); }
    finally { setBusy(false); }
  }

  async function preparar() {
    setBusy(true);
    try { toast(( await api.contactProjectOptions(projectId, [o.numero])).replace(/\*/g, ''), { duration: 8000 }); }
    catch (e) { toast.error((e as Error).message); }
    finally { setBusy(false); }
  }

  return (
    <li className={cn('flex flex-col gap-2 px-4 py-3', o.estado === 'descartado' && 'opacity-60')}>
      <div className="flex items-start gap-2">
        <span className="mt-0.5 w-5 shrink-0 text-sm text-muted-foreground tabular-nums">{o.numero}.</span>
        <div className="min-w-0 flex-1">
          <p className="font-medium leading-snug">
            {o.titulo}
            {o.precio && <span className="font-normal text-muted-foreground"> · {o.precio}</span>}
          </p>
          {o.resumen && <p className="text-sm text-muted-foreground">{o.resumen}</p>}
          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            {o.contacto_nombre && <span>{o.contacto_nombre}</span>}
            {o.telefono && <span className="inline-flex items-center gap-1"><Phone className="size-3" /> {o.telefono}</span>}
            {o.fuente === 'foto' && <Badge variant="outline">de una foto</Badge>}
            {o.respondio_at && <Badge>Respondió</Badge>}
            {dias !== null && o.estado === 'esperando' && (
              <span className={cn(dias >= 3 && 'text-warning')}>⏳ {dias === 0 ? 'esperando desde hoy' : `${dias} d esperando`}</span>
            )}
            {o.url && (
              <a href={o.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 underline-offset-2 hover:underline">
                Ver anuncio <ExternalLink className="size-3" />
              </a>
            )}
          </div>
          {o.ultima_respuesta && (
            <p className="mt-1.5 rounded-md bg-muted/50 px-2 py-1 text-xs">💬 &quot;{o.ultima_respuesta}&quot;</p>
          )}
          {o.disponible_sugerido && o.disponible === 'sin_confirmar' && (
            <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs">
              <span className="text-muted-foreground">Parece decir: {o.disponible_sugerido === 'si' ? 'sí está disponible' : 'ya no está disponible'}.</span>
              <Button size="sm" variant="secondary" className="h-6 px-2 text-xs" onClick={() => disponible(o.disponible_sugerido!)}>
                <Check /> Confirmar
              </Button>
            </div>
          )}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2 pl-7">
        <NativeSelect value={o.estado} aria-label={`Estado de la opción ${o.numero}`} className="h-8 w-auto"
          onChange={(e) => api.setOptionState(o.id, e.target.value as OpcionEstado).catch((err) => toast.error(err.message))}>
          {ESTADOS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
        </NativeSelect>
        <NativeSelect value={o.disponible ?? 'sin_confirmar'} aria-label={`Disponibilidad de la opción ${o.numero}`}
          className={cn('h-8 w-auto', o.disponible === 'si' && 'text-primary', o.disponible === 'no' && 'text-muted-foreground')}
          onChange={(e) => disponible(e.target.value as Disponible)}>
          {DISPONIBLE.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
        </NativeSelect>
        {espera && !o.respondio_at && o.estado === 'esperando' && (
          <Button size="sm" variant="ghost" onClick={recordar} disabled={busy} title={espera.recordatorio_borrador ?? ''}>
            <Bell /> Recordar
          </Button>
        )}
        {o.telefono && !o.incoming_message_id && o.estado !== 'descartado' && (
          <Button size="sm" variant="secondary" onClick={preparar} disabled={busy}>
            {busy ? <Loader2 className="animate-spin" /> : <MessageSquarePlus />} Preparar mensaje
          </Button>
        )}
        {o.incoming_message_id && o.estado === 'por_contactar' && <span className="text-xs text-muted-foreground">Mensaje listo en tu Buzón</span>}
      </div>
    </li>
  );
}

export function ProjectDetailPage({ id }: { id: string }) {
  const api = getApi();
  const [d, setD] = useState<ProjectDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [buscando, setBuscando] = useState(false);
  const [paso, setPaso] = useState('');
  const [verDescartadas, setVerDescartadas] = useState(false);

  const load = useCallback(async () => {
    try { setD(await api.loadProject(id)); setError(null); } catch (e) { setError((e as Error).message); }
  }, [api, id]);

  useEffect(() => {
    load();
    let t: ReturnType<typeof setTimeout> | null = null;
    const unsub = api.subscribe(() => { if (t) clearTimeout(t); t = setTimeout(load, 200); });
    return () => { if (t) clearTimeout(t); unsub(); };
  }, [api, load]);

  if (error && !d) return <p className="p-8 text-center text-muted-foreground">No pude abrir el proyecto: {error}</p>;
  if (!d) return <div className="flex h-dvh items-center justify-center"><Loader2 className="size-5 animate-spin text-muted-foreground" /></div>;

  const { project: p, opciones, tasks } = d;
  const cuenta = d.cuentas?.find((c) => c.id === p.cuenta_id) ?? null;
  const esperaPorTarea = new Map(tasks.filter((t) => t.estado === 'esperando').map((t) => [t.id, t]));
  const presentacion = paraPresentacion(opciones);
  const tareasPresentacion = tasks.filter((t) => t.etapa === 'presentacion');
  // Un solo siguiente paso visible: lo que está en Musts primero, luego lo urgente e importante
  const rango: Record<Cuadrante, number> = { ui: 0, in: 1, un: 2, nn: 3 };
  const pasos = tasks.filter((t) => t.estado === 'hoy' || t.estado === 'backlog')
    .sort((a, b) => (a.estado === 'hoy' ? 0 : 1) - (b.estado === 'hoy' ? 0 : 1)
      || rango[cuadranteDe(a)] - rango[cuadranteDe(b)] || a.created_at.localeCompare(b.created_at));
  const siguiente = pasos[0] ?? null;
  const visibles = opciones.filter((o) => o.estado !== 'descartado').sort((a, b) => ORDEN[a.estado] - ORDEN[b.estado] || a.numero - b.numero);
  const descartadas = opciones.filter((o) => o.estado === 'descartado');
  // Opciones solo para proyectos de búsqueda (ej. locales); los demás ven solo sus tareas
  const conOpciones = opciones.length > 0 || !!p.ultima_busqueda_at || !!p.plantilla_nombre || !!p.cuenta_id;

  async function copiarPresentacion() {
    await navigator.clipboard.writeText(textoPresentacion(cuenta?.nombre ?? null, p.nombre, presentacion));
    toast('Lista copiada. Pégala en tu presentación.');
  }

  async function buscar() {
    setBuscando(true);
    try { toast((await api.searchProject(id)).split('\n')[0], { duration: 6000 }); await load(); }
    catch (e) { toast.error((e as Error).message); }
    finally { setBuscando(false); }
  }

  async function hecho() {
    if (!siguiente) return;
    try { await api.completeTask(siguiente.id); toast.success('¡Hecho! Un paso menos.'); await load(); } catch (e) { toast.error((e as Error).message); }
  }

  async function aHoy() {
    if (!siguiente) return;
    try {
      const slot = await api.promoteTask(siguiente.id);
      toast(slot ? `Subió a tus Musts, lugar ${slot}.` : 'Tus Musts ya tienen 3. Termina o pospón una primero.');
      await load();
    } catch (e) { toast.error((e as Error).message); }
  }

  async function agregarPaso(e: React.FormEvent) {
    e.preventDefault();
    if (!paso.trim()) return;
    try { await api.addProjectStep(id, paso.trim()); setPaso(''); await load(); } catch (err) { toast.error((err as Error).message); }
  }

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6 px-4 pb-24 pt-6">
      <header className="flex items-start gap-2">
        <Button asChild size="icon" variant="ghost" aria-label="Volver"><Link href={cuenta ? `/cuentas/${cuenta.id}` : '/'}><ArrowLeft /></Link></Button>
        <div className="min-w-0">
          {cuenta && <Link href={`/cuentas/${cuenta.id}`} className="text-xs font-semibold uppercase tracking-wider text-primary hover:underline">{cuenta.nombre}</Link>}
          <h1 className="flex items-center gap-2 text-xl font-semibold">
            <span className="size-2.5 shrink-0 rounded-full" style={{ background: p.color }} /> {p.nombre}
          </h1>
          {p.resumen && <p className="text-sm text-muted-foreground">{p.resumen}</p>}
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <ImportanceBadge id={p.id} importancia={p.importancia ?? 'media'} />
            <CuentaSelect p={p} cuentas={d.cuentas ?? []} />
            {!p.cuenta_id && <AreaSelect p={p} />}
            {p.ultimo_movimiento_at && (
              <span className={cn('text-xs', daysSince(p.ultimo_movimiento_at) >= 7 ? 'text-warning' : 'text-muted-foreground')}>
                Último movimiento: {daysSince(p.ultimo_movimiento_at) === 0 ? 'hoy' : `hace ${daysSince(p.ultimo_movimiento_at)} d`}
              </span>
            )}
          </div>
        </div>
      </header>

      {!!p.ficha?.length && (
        <dl className="grid grid-cols-2 gap-x-4 gap-y-2 rounded-xl border bg-card p-4 text-sm sm:grid-cols-3">
          {p.ficha.map((f) => (
            <div key={f.campo}>
              <dt className="text-xs text-muted-foreground">{f.campo}</dt>
              <dd>{f.valor}</dd>
            </div>
          ))}
        </dl>
      )}

      <section aria-labelledby="paso-title" className="flex flex-col gap-2">
        <h2 id="paso-title" className="text-lg font-semibold">Siguiente paso</h2>
        {siguiente ? (
          <div className="flex flex-col gap-3 rounded-xl border bg-card p-4">
            <div>
              <p className="font-medium">{siguiente.titulo}</p>
              {siguiente.primer_paso && siguiente.primer_paso !== siguiente.titulo && (
                <p className="text-sm text-muted-foreground">Paso 1: {siguiente.primer_paso}</p>
              )}
            </div>
            <div className="flex gap-2">
              <Button size="sm" onClick={hecho}><Check /> Hecho</Button>
              {siguiente.estado === 'hoy'
                ? <span className="self-center text-xs text-muted-foreground">Está en tus Musts de hoy</span>
                : <Button size="sm" variant="secondary" onClick={aHoy}><ArrowUp /> Subir a Musts</Button>}
            </div>
          </div>
        ) : (
          <form onSubmit={agregarPaso} className="flex gap-2">
            <Input value={paso} onChange={(e) => setPaso(e.target.value)} placeholder="¿Qué sigue? Algo de menos de 5 minutos" aria-label="Siguiente paso" maxLength={200} />
            <Button type="submit" variant="secondary" disabled={!paso.trim()}><Plus /> Agregar</Button>
          </form>
        )}
      </section>


      {!conOpciones ? (
        <Button size="sm" variant="ghost" className="self-start text-muted-foreground" onClick={buscar} disabled={buscando}>
          {buscando ? <Loader2 className="animate-spin" /> : <Search />} {buscando ? 'Buscando… (hasta 1 min)' : 'Buscar opciones en internet para este proyecto'}
        </Button>
      ) : (
      <section aria-labelledby="opciones-title" className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <h2 id="opciones-title" className="text-lg font-semibold">
            Búsqueda de espacios {opciones.length > 0 && <span className="text-sm font-normal text-muted-foreground tabular-nums">{visibles.length}</span>}
          </h2>
          <Button size="sm" variant="secondary" onClick={buscar} disabled={buscando}>
            {buscando ? <Loader2 className="animate-spin" /> : <Search />} {buscando ? 'Buscando… (hasta 1 min)' : 'Buscar opciones'}
          </Button>
        </div>
        {visibles.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Aún no hay opciones. Busca en internet o mándate la foto de un letrero con &quot;contáctalo para {p.nombre.toLowerCase()}&quot;.
          </p>
        ) : (
          <ul className="flex flex-col divide-y rounded-xl border bg-card">
            {visibles.map((o) => <OptionRow key={o.id} o={o} projectId={id} espera={o.task_id ? esperaPorTarea.get(o.task_id) : null} />)}
          </ul>
        )}
        {descartadas.length > 0 && (
          <div>
            <Button size="sm" variant="link" className="px-0" onClick={() => setVerDescartadas((v) => !v)}>
              {verDescartadas ? 'Ocultar' : 'Ver'} descartadas ({descartadas.length})
            </Button>
            {verDescartadas && (
              <ul className="flex flex-col divide-y rounded-xl border bg-card">
                {descartadas.map((o) => <OptionRow key={o.id} o={o} projectId={id} />)}
              </ul>
            )}
          </div>
        )}
        <p className="text-xs text-muted-foreground">
          En WhatsApp responde &quot;contacta 1 2&quot; para preparar mensajes. Nada se envía sin tu ok.
        </p>
      </section>
      )}

      {conOpciones && (
        <section aria-labelledby="pres-title" className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <h2 id="pres-title" className="text-lg font-semibold">
              Presentación{cuenta ? ` para ${cuenta.nombre}` : ''} <span className="text-sm font-normal text-muted-foreground tabular-nums">{presentacion.length}</span>
            </h2>
            {presentacion.length > 0 && <Button size="sm" variant="secondary" onClick={copiarPresentacion}><Copy /> Copiar lista</Button>}
          </div>
          {presentacion.length === 0 ? (
            <p className="text-sm text-muted-foreground">Aquí aparecen solos los espacios que marques como &quot;Interesa&quot; y que el broker confirmó como disponibles.</p>
          ) : (
            <ul className="flex flex-col divide-y rounded-xl border bg-card">
              {presentacion.map((o) => (
                <li key={o.id} className="px-4 py-2.5 text-sm">
                  <span className="font-medium">{o.titulo}</span>
                  {o.precio && <span className="text-muted-foreground"> · {o.precio}</span>}
                  {o.contacto_nombre && <span className="block text-xs text-muted-foreground">Broker: {o.contacto_nombre}</span>}
                </li>
              ))}
            </ul>
          )}
          <TasksTable
            titulo="Tareas de la presentación" tasks={tareasPresentacion} onChanged={load}
            onAdd={(titulo) => api.addProjectStep(id, titulo, 'presentacion')}
            placeholder="Ej.: Armar la presentación · Mandarla · Pedir comentarios"
          />
        </section>
      )}

      <TasksTable
        tasks={tasks.filter((t) => t.etapa !== 'presentacion')} onChanged={load}
        onAdd={(titulo) => api.addProjectStep(id, titulo)}
        hint={<>En WhatsApp: escribe &quot;{tagOf(p.nombre)} llamar a Luis&quot; para guardar una tarea aquí, o &quot;mover a {tagOf(p.nombre)}&quot; justo después de guardarla.</>}
      />

      {p.origen_texto && (
        <details className="text-sm text-muted-foreground">
          <summary className="cursor-pointer">Mensaje original</summary>
          <p className="mt-2 whitespace-pre-line rounded-lg border p-3">{p.origen_texto}</p>
        </details>
      )}
    </div>
  );
}
