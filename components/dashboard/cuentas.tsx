'use client';
import Link from 'next/link';
import { useState } from 'react';
import { ChevronRight, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { lineaResumen } from '@/lib/cuentas';
import { getApi, type CuentaSummary } from '@/lib/dashboard/use-dashboard';

export function hace(dias: number, iso?: string) {
  if (dias >= 1) return dias === 1 ? 'hace 1 d' : `hace ${dias} d`;
  if (!iso) return 'hoy';
  const h = Math.floor((Date.now() - new Date(iso).getTime()) / 36e5);
  return h < 1 ? 'hace un rato' : `hace ${h} h`;
}

/** Tarjeta de una cuenta: sus proyectos con el estatus de la búsqueda y el siguiente paso de cada uno. */
function CuentaCard({ s }: { s: CuentaSummary }) {
  const c = s.cuenta;
  const visibles = s.proyectos.slice(0, 4);
  return (
    <article className="flex flex-col rounded-xl border bg-card">
      <Link href={`/cuentas/${c.id}`} className="flex items-center gap-2 px-4 pb-2 pt-3 hover:opacity-80">
        <span className="size-2.5 shrink-0 rounded-full" style={{ background: c.color }} />
        <h3 className="min-w-0 flex-1 truncate font-semibold">{c.nombre}</h3>
        <span className={cn('shrink-0 rounded-full bg-muted px-2 py-0.5 text-[11px]', s.quieto ? 'text-warning' : 'text-muted-foreground')} title="Último movimiento">
          {s.quieto ? `quieta ${s.diasQuieto} d` : hace(s.diasQuieto, c.ultimo_movimiento_at)}
        </span>
        <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
      </Link>

      {s.proyectos.length === 0 && s.tareas.length === 0 && (
        <p className="px-4 pb-3 text-sm text-muted-foreground">Sin proyectos todavía.</p>
      )}

      <ul className="flex flex-col">
        {visibles.map((p) => {
          const linea = lineaResumen(p.busqueda);
          return (
            <li key={p.project.id} className="border-t px-4 py-2.5">
              <Link href={`/proyectos/${p.project.id}`} className="block hover:opacity-80">
                <p className="truncate text-sm font-medium">{p.project.nombre}</p>
                {linea && <p className="text-xs text-muted-foreground">{linea}</p>}
                <p className="truncate text-xs">
                  {p.siguiente
                    ? <span className="text-muted-foreground">→ {p.siguiente.titulo}{p.siguiente.estado === 'hoy' && <span className="text-primary"> · en Musts</span>}</span>
                    : <span className="text-warning">→ Elige un siguiente paso</span>}
                </p>
              </Link>
            </li>
          );
        })}
        {s.proyectos.length > visibles.length && (
          <li className="border-t px-4 py-2 text-xs text-muted-foreground">
            <Link href={`/cuentas/${c.id}`}>+ {s.proyectos.length - visibles.length} proyectos más</Link>
          </li>
        )}
        {s.tareas.length > 0 && (
          <li className="border-t px-4 py-2 text-xs text-muted-foreground">
            {s.tareas.length === 1 ? `Tarea: ${s.tareas[0].titulo}` : `${s.tareas.length} tareas de la cuenta`}
          </li>
        )}
      </ul>
    </article>
  );
}

function NuevaCuenta() {
  const [open, setOpen] = useState(false);
  const [nombre, setNombre] = useState('');
  async function crear(e: React.FormEvent) {
    e.preventDefault();
    if (nombre.trim().length < 2) return;
    try { await getApi().createCuenta(nombre); setNombre(''); setOpen(false); toast.success('Cuenta creada.'); }
    catch (err) { toast.error((err as Error).message); }
  }
  if (!open) {
    return <Button size="sm" variant="ghost" onClick={() => setOpen(true)}><Plus /> Nueva cuenta</Button>;
  }
  return (
    <form onSubmit={crear} className="flex items-center gap-2">
      <Input autoFocus value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder="Nombre del cliente" aria-label="Nombre de la cuenta" className="h-8 w-48" maxLength={60} />
      <Button type="submit" size="sm" disabled={nombre.trim().length < 2}>Crear</Button>
    </form>
  );
}

export function CuentasSection({ cuentas }: { cuentas: CuentaSummary[] }) {
  return (
    <section aria-labelledby="cuentas-title" className="flex flex-col gap-3">
      <header className="flex items-center gap-2">
        <h2 id="cuentas-title" className="text-lg font-semibold">Mis cuentas</h2>
        <span className="text-sm text-muted-foreground tabular-nums">{cuentas.length}</span>
        <div className="ml-auto"><NuevaCuenta /></div>
      </header>
      {cuentas.length === 0 ? (
        <p className="text-sm text-muted-foreground">Agrega tu primer cliente con &quot;Nueva cuenta&quot;.</p>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {cuentas.map((s) => <CuentaCard key={s.cuenta.id} s={s} />)}
        </div>
      )}
    </section>
  );
}
