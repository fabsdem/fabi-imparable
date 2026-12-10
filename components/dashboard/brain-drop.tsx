'use client';
import { useRef, useState } from 'react';
import { Brain, Camera, Loader2, X } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { NativeSelect } from '@/components/ui/native-select';
import { Textarea } from '@/components/ui/textarea';
import { shrinkImage } from '@/lib/image';
import type { Project } from '@/lib/dashboard/types';
import { getApi } from '@/lib/dashboard/use-dashboard';

/**
 * Brain Drop: vacía la cabeza aquí (una idea por línea) y la IA lo acomoda en la matriz.
 * Una sola línea funciona como captura rápida. Con foto, prepara el mensaje para contactar.
 */
export function BrainDrop({ projects }: { projects: Project[] }) {
  const [text, setText] = useState('');
  const [image, setImage] = useState<string | null>(null);
  const [projectId, setProjectId] = useState('');
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const activos = projects.filter((p) => !p.archivado);
  const trabajo = activos.filter((p) => p.area === 'trabajo');
  const personal = activos.filter((p) => p.area !== 'trabajo');

  async function pick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try { setImage(await shrinkImage(file)); } catch { toast.error('No pude abrir esa foto. Prueba con otra o con una captura de pantalla.'); }
  }

  async function submit(e?: React.FormEvent) {
    e?.preventDefault();
    const t = text.trim();
    if ((!image && t.length < 2) || busy) return;
    setBusy(true);
    try {
      const confirmacion = await getApi().capture(t, image ?? undefined, {
        projectId: projectId || null,
        brainDrop: !image && t.includes('\n'),
      });
      setText('');
      setImage(null);
      toast(confirmacion.replace(/^🤖\s*/, '').replace(/\*/g, ''), { duration: 8000 });
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-3 rounded-xl border bg-card p-4" aria-labelledby="drop-title">
      <h2 id="drop-title" className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-primary">
        <Brain className="size-4" /> Brain Drop
      </h2>
      {image && (
        <div className="flex items-center gap-2">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={image} alt="Foto adjunta" className="size-14 rounded-lg border object-cover" />
          <p className="text-xs text-muted-foreground">Dime qué hago con la foto, ej. &quot;contáctalo para el local&quot;.</p>
          <Button type="button" size="icon" variant="ghost" aria-label="Quitar foto" onClick={() => setImage(null)} disabled={busy}><X /></Button>
        </div>
      )}
      <Textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) submit(); }}
        placeholder={image ? 'Ej.: contáctalo para el local' : 'Suelta todo lo que traes en la cabeza, una idea por línea.\nEj.: pagar luz\n#crex mandar fotos del local a Ana\nbuscar dentista'}
        aria-label="Brain Drop"
        className="min-h-24 bg-background text-[15px]"
        disabled={busy}
      />
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" size="icon" variant="ghost" aria-label="Agregar foto" title="Agregar foto (ej. un letrero con teléfono)"
          className="text-muted-foreground" onClick={() => fileRef.current?.click()} disabled={busy}>
          <Camera />
        </Button>
        <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={pick} />
        {activos.length > 0 && !image && (
          <NativeSelect value={projectId} onChange={(e) => setProjectId(e.target.value)} aria-label="Proyecto" className="h-9 w-auto max-w-52" disabled={busy}>
            <option value="">Proyecto: la IA elige</option>
            {trabajo.length > 0 && <optgroup label="Trabajo · CREX">{trabajo.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}</optgroup>}
            {personal.length > 0 && <optgroup label="Personal">{personal.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}</optgroup>}
          </NativeSelect>
        )}
        <p className="hidden flex-1 text-xs text-muted-foreground lg:block">También por WhatsApp o nota de voz. Usa #proyecto para elegir dónde va.</p>
        <Button type="submit" className="ml-auto" disabled={busy || (!image && text.trim().length < 2)}>
          {busy ? <Loader2 className="animate-spin" /> : null} {busy ? 'Organizando…' : 'Organizar'}
        </Button>
      </div>
    </form>
  );
}
