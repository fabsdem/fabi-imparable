'use client';
import { useRef, useState } from 'react';
import { Camera, CornerDownLeft, Loader2, X } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { getApi } from '@/lib/dashboard/use-dashboard';

/** Reduce la foto en el navegador (lado mayor 1600 px, JPEG) para que suba rápido. */
async function shrink(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas.toDataURL('image/jpeg', 0.85);
}

/** Captura sin fricción: escribe, Enter, y la IA decide dónde va. Con foto, prepara un mensaje para contactar. */
export function QuickCapture() {
  const [text, setText] = useState('');
  const [image, setImage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  async function pick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      setImage(await shrink(file));
    } catch {
      toast.error('No pude abrir esa foto. Prueba con otra o con una captura de pantalla.');
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const t = text.trim();
    if ((!image && t.length < 2) || busy) return;
    setBusy(true);
    try {
      const confirmacion = await getApi().capture(t, image ?? undefined);
      setText('');
      setImage(null);
      toast(confirmacion.replace(/^🤖\s*/, '').replace(/\*/g, ''), { duration: 7000 });
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-2">
      {image && (
        <div className="flex items-center gap-2">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={image} alt="Foto adjunta" className="size-14 rounded-lg border object-cover" />
          <p className="text-xs text-muted-foreground">Dime qué hago con la foto, ej. &quot;contáctalo para el local&quot;.</p>
          <Button type="button" size="icon" variant="ghost" aria-label="Quitar foto" onClick={() => setImage(null)} disabled={busy}>
            <X />
          </Button>
        </div>
      )}
      <div className="relative">
        <Input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={image ? 'Ej.: contáctalo para el local' : '¿Qué tienes en la cabeza? Escríbelo y suéltalo…'}
          aria-label="Captura rápida"
          className="h-11 pl-11 pr-10 text-base"
          disabled={busy}
        />
        <Button
          type="button" size="icon" variant="ghost" aria-label="Agregar foto" title="Agregar foto (ej. un letrero con teléfono)"
          className="absolute left-1 top-1/2 size-9 -translate-y-1/2 text-muted-foreground"
          onClick={() => fileRef.current?.click()} disabled={busy}
        >
          <Camera />
        </Button>
        <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={pick} />
        <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground">
          {busy ? <Loader2 className="size-4 animate-spin" /> : <CornerDownLeft className="size-4" />}
        </span>
      </div>
    </form>
  );
}
