'use client';
import { Feather, Timer } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import type { DashTask } from '@/lib/dashboard/types';
import { getApi } from '@/lib/dashboard/use-dashboard';
import { useFocus } from './focus';

/** Modo suave: una sola micro-tarea, sin listas ni contadores. */
export function LowEnergyView({ micro, onExit }: { micro: DashTask | null; onExit: () => void }) {
  const focus = useFocus();
  return (
    <section className="mx-auto flex max-w-md flex-col items-center gap-6 py-12 text-center">
      <Feather className="size-8 text-primary" />
      <div>
        <h2 className="text-xl font-semibold">Modo suave</h2>
        <p className="mt-1 text-muted-foreground">Hoy basta con poco. Todo lo demás sigue guardado.</p>
      </div>
      {micro ? (
        <div className="w-full rounded-xl border bg-card p-5 text-left">
          <p className="text-sm text-muted-foreground">Si te provoca, solo esto:</p>
          <p className="mt-1 font-medium">{micro.titulo}</p>
          {micro.primer_paso && <p className="mt-3 rounded-lg bg-primary/10 px-3 py-2.5 text-[15px]">{micro.primer_paso}</p>}
          <div className="mt-4 flex gap-2">
            <Button
              onClick={async () => {
                await getApi().completeTask(micro.id);
                toast.success('✓ Hecho. Con eso basta por hoy.');
              }}
            >
              Lo hice
            </Button>
            <Button variant="ghost" onClick={() => focus.start(micro.id, micro.titulo, 15)}><Timer /> 15 min</Button>
          </div>
        </div>
      ) : (
        <p className="rounded-xl border bg-card p-5">Hoy basta con tomar agua y responder lo urgente.</p>
      )}
      <Button variant="link" onClick={onExit}>Salir del modo suave</Button>
    </section>
  );
}
