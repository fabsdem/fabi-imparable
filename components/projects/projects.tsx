'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { ArrowLeft, FolderOpen, Loader2, Search, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { useDashboard } from '@/lib/dashboard/use-dashboard';

/** Crear un proyecto pegando el mensaje (ej. un cliente que busca local). */
function NewFromMessage() {
  const { api } = useDashboard();
  const router = useRouter();
  const [texto, setTexto] = useState('');
  const [buscar, setBuscar] = useState(true);
  const [busy, setBusy] = useState(false);

  async function crear() {
    setBusy(true);
    try {
      const r = await api.createProjectFromText(texto.trim(), buscar);
      router.push(`/proyectos/${r.projectId}`);
    } catch (e) { toast.error((e as Error).message); setBusy(false); }
  }

  return (
    <section className="flex flex-col gap-3 rounded-xl border bg-card p-4">
      <h2 className="font-semibold">Nuevo proyecto desde un mensaje</h2>
      <Textarea value={texto} onChange={(e) => setTexto(e.target.value)} rows={4} disabled={busy}
        placeholder='Pega aquí el mensaje, ej.: "Busco local de 80 m2 en el centro, máximo 25 mil al mes, para enero"' aria-label="Mensaje" />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Switch id="buscar" checked={buscar} onCheckedChange={setBuscar} disabled={busy} />
          <Label htmlFor="buscar">Buscar opciones en internet</Label>
        </div>
        <Button onClick={crear} disabled={busy || texto.trim().length < 5}>
          {busy ? <Loader2 className="animate-spin" /> : buscar ? <Search /> : <Sparkles />}
          {busy ? (buscar ? 'Creando y buscando… (hasta 1 min)' : 'Creando…') : 'Crear proyecto'}
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">
        También desde WhatsApp: reenvía el mensaje a tu chat propio y escribe &quot;búscalo&quot; (o &quot;haz proyecto&quot; si no quieres búsqueda).
      </p>
    </section>
  );
}

export function ProjectsPage() {
  const { data, derived } = useDashboard();
  if (!data || !derived) {
    return <div className="flex h-dvh items-center justify-center"><Loader2 className="size-5 animate-spin text-muted-foreground" /></div>;
  }
  const activos = data.projects.filter((p) => !p.archivado);
  const abiertas = (id: string) => data.tasks.filter((t) => t.project_id === id && t.estado !== 'hecha').length;

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6 px-4 pb-24 pt-6">
      <header className="flex items-center gap-2">
        <Button asChild size="icon" variant="ghost" aria-label="Volver"><Link href="/"><ArrowLeft /></Link></Button>
        <h1 className="text-xl font-semibold">Proyectos</h1>
      </header>

      <NewFromMessage />

      <ul className="flex flex-col divide-y rounded-xl border bg-card">
        {activos.map((p) => (
          <li key={p.id}>
            <Link href={`/proyectos/${p.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-secondary/50">
              <span className="size-2.5 shrink-0 rounded-full" style={{ background: p.color }} />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{p.nombre}</span>
                {p.resumen && <span className="block truncate text-sm text-muted-foreground">{p.resumen}</span>}
              </span>
              <span className="text-sm text-muted-foreground tabular-nums">{abiertas(p.id) || ''}</span>
            </Link>
          </li>
        ))}
        {activos.length === 0 && (
          <li className="flex items-center gap-2 px-4 py-3 text-sm text-muted-foreground"><FolderOpen className="size-4" /> Aún no hay proyectos.</li>
        )}
      </ul>
    </div>
  );
}
