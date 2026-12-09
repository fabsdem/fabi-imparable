'use client';
import { useState } from 'react';
import { CornerDownLeft, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Input } from '@/components/ui/input';
import { getApi } from '@/lib/dashboard/use-dashboard';

/** Captura sin fricción: escribe, Enter, y la IA decide dónde va. */
export function QuickCapture() {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const t = text.trim();
    if (t.length < 2 || busy) return;
    setBusy(true);
    try {
      const confirmacion = await getApi().capture(t);
      setText('');
      toast(confirmacion.replace(/^🤖\s*/, ''), { duration: 6000 });
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="relative">
      <Input
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="¿Qué tienes en la cabeza? Escríbelo y suéltalo…"
        aria-label="Captura rápida"
        className="h-11 pr-10 text-base"
        disabled={busy}
      />
      <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground">
        {busy ? <Loader2 className="size-4 animate-spin" /> : <CornerDownLeft className="size-4" />}
      </span>
    </form>
  );
}
