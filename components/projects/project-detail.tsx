'use client';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, ArrowUp, Check, ExternalLink, Loader2, MessageSquarePlus, Phone, Plus, Search } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import { cn } from '@/lib/utils';
import type { OpcionEstado, ProjectDetail, ProjectOption } from '@/lib/dashboard/types';
import { daysSince, getApi } from '@/lib/dashboard/use-dashboard';

const ESTADOS: { value: OpcionEstado; label: string }[] = [
  { value: 'por_contactar', label: 'Por contactar' },
  { value: 'esperando', label: 'Esperando respuesta' },
  { value: 'interesa', label: 'Interesa' },
  { value: 'descartado', label: 'Descartado' },
];
const ORDEN: Record<OpcionEstado, number> = { interesa: 0, esperando: 1, por_contactar: 2, descartado: 3 };

function OptionRow({ o, projectId }: { o: ProjectOption; projectId: string }) {
  const [busy, setBusy] = useState(false);
  const api = getApi();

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
            {o.url && (
              <a href={o.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 underline-offset-2 hover:underline">
                Ver anuncio <ExternalLink className="size-3" />
              </a>
            )}
          </div>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2 pl-7">
        <NativeSelect value={o.estado} aria-label={`Estado de la opción ${o.numero}`} className="h-8 w-auto"
          onChange={(e) => api.setOptionState(o.id, e.target.value as OpcionEstado).catch((err) => toast.error(err.message))}>
          {ESTADOS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
        </NativeSelect>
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
  // Un solo siguiente paso visible (lo que está en Hoy primero)
  const pasos = tasks.filter((t) => t.estado === 'hoy' || t.estado === 'backlog')
    .sort((a, b) => (a.estado === 'hoy' ? -1 : 0) - (b.estado === 'hoy' ? -1 : 0));
  const siguiente = pasos[0] ?? null;
  const esperando = tasks.filter((t) => t.estado === 'esperando');
  const visibles = opciones.filter((o) => o.estado !== 'descartado').sort((a, b) => ORDEN[a.estado] - ORDEN[b.estado] || a.numero - b.numero);
  const descartadas = opciones.filter((o) => o.estado === 'descartado');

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
      toast(slot ? `Subió a Hoy, lugar ${slot}.` : 'Hoy ya tiene 3. Termina o pospón una primero.');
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
        <Button asChild size="icon" variant="ghost" aria-label="Volver"><Link href="/proyectos"><ArrowLeft /></Link></Button>
        <div className="min-w-0">
          <h1 className="flex items-center gap-2 text-xl font-semibold">
            <span className="size-2.5 shrink-0 rounded-full" style={{ background: p.color }} /> {p.nombre}
          </h1>
          {p.resumen && <p className="text-sm text-muted-foreground">{p.resumen}</p>}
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
                ? <span className="self-center text-xs text-muted-foreground">Está en tu Hoy</span>
                : <Button size="sm" variant="secondary" onClick={aHoy}><ArrowUp /> Subir a Hoy</Button>}
            </div>
          </div>
        ) : (
          <form onSubmit={agregarPaso} className="flex gap-2">
            <Input value={paso} onChange={(e) => setPaso(e.target.value)} placeholder="¿Qué sigue? Algo de menos de 5 minutos" aria-label="Siguiente paso" maxLength={200} />
            <Button type="submit" variant="secondary" disabled={!paso.trim()}><Plus /> Agregar</Button>
          </form>
        )}
        {esperando.length > 0 && (
          <ul className="flex flex-col gap-1 text-sm text-muted-foreground">
            {esperando.map((t) => (
              <li key={t.id}>
                ⏳ {t.contacto_nombre ?? t.titulo} · {daysSince(t.esperando_desde) === 0 ? 'hoy' : `${daysSince(t.esperando_desde)} d`}
                {t.contacto_respondio_at && <span className="text-primary"> · respondió</span>}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="opciones-title" className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <h2 id="opciones-title" className="text-lg font-semibold">
            Opciones {opciones.length > 0 && <span className="text-sm font-normal text-muted-foreground tabular-nums">{visibles.length}</span>}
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
            {visibles.map((o) => <OptionRow key={o.id} o={o} projectId={id} />)}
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

      {p.origen_texto && (
        <details className="text-sm text-muted-foreground">
          <summary className="cursor-pointer">Mensaje original</summary>
          <p className="mt-2 whitespace-pre-line rounded-lg border p-3">{p.origen_texto}</p>
        </details>
      )}
    </div>
  );
}
