'use client';
import { useEffect } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';

/** Si algo falla en una página, muestra el error en pantalla para poder copiarlo. */
export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { console.error(error); }, [error]);
  return (
    <div className="mx-auto flex min-h-dvh max-w-lg flex-col justify-center gap-4 px-4">
      <AlertTriangle className="size-6 text-warning" />
      <h1 className="text-lg font-semibold">Algo falló en esta página</h1>
      <p className="text-sm text-muted-foreground">Toma una captura de este recuadro y mándala para arreglarlo:</p>
      <pre className="whitespace-pre-wrap break-words rounded-xl border bg-card p-3 text-xs">
        {error.message || 'Error sin mensaje'}
        {error.digest ? `\n(código ${error.digest})` : ''}
      </pre>
      <div className="flex gap-2">
        <Button onClick={() => reset()}><RotateCcw /> Intentar de nuevo</Button>
        <Button variant="ghost" onClick={() => { window.location.href = '/'; }}>Ir al inicio</Button>
      </div>
    </div>
  );
}
