'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { ArrowLeft, Loader2, Plus, Search, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { NativeSelect } from '@/components/ui/native-select';
import { ProjectsPanel } from '@/components/dashboard/projects-panel';
import type { Area } from '@/lib/dashboard/types';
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

const COLORES = ['#7dd3c0', '#c4b5fd', '#fcd34d', '#fda4af', '#93c5fd', '#a1a1aa'];

/** Proyecto sencillo: solo nombre y área (ej. "Newsletter CREX"). */
function NewSimple({ count }: { count: number }) {
  const { api } = useDashboard();
  const [nombre, setNombre] = useState('');
  const [area, setArea] = useState<Area>('trabajo');
  const [busy, setBusy] = useState(false);
  async function crear(e: React.FormEvent) {
    e.preventDefault();
    if (nombre.trim().length < 2) return;
    setBusy(true);
    try { await api.createProject(nombre.trim(), COLORES[count % COLORES.length], area); setNombre(''); toast.success('Proyecto creado.'); }
    catch (err) { toast.error((err as Error).message); }
    finally { setBusy(false); }
  }
  return (
    <form onSubmit={crear} className="flex flex-wrap items-center gap-2">
      <Input value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder="O un proyecto sencillo: escribe el nombre" aria-label="Nombre del proyecto" maxLength={60} className="min-w-48 flex-1" disabled={busy} />
      <NativeSelect value={area} onChange={(e) => setArea(e.target.value as Area)} aria-label="Área" className="w-auto" disabled={busy}>
        <option value="trabajo">Trabajo · CREX</option>
        <option value="personal">Personal</option>
      </NativeSelect>
      <Button type="submit" variant="secondary" disabled={busy || nombre.trim().length < 2}><Plus /> Crear</Button>
    </form>
  );
}

export function ProjectsPage() {
  const { data, derived } = useDashboard();
  if (!data || !derived) {
    return <div className="flex h-dvh items-center justify-center"><Loader2 className="size-5 animate-spin text-muted-foreground" /></div>;
  }

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6 px-4 pb-24 pt-6">
      <header className="flex items-center gap-2">
        <Button asChild size="icon" variant="ghost" aria-label="Volver"><Link href="/"><ArrowLeft /></Link></Button>
        <h1 className="text-xl font-semibold">Proyectos</h1>
      </header>

      <NewFromMessage />
      <NewSimple count={data.projects.length} />

      <ProjectsPanel proyectos={derived.proyectos} footer={false} />
    </div>
  );
}
