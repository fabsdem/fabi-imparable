'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { cn } from '@/lib/utils';
import { ChevronDown, Feather, FolderOpen, Loader2, Settings, WifiOff } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { useDashboard } from '@/lib/dashboard/use-dashboard';
import { BrainDrop } from './brain-drop';
import { CuentasSection } from './cuentas';
import { FocusBar, FocusProvider } from './focus';
import { InboxSection } from './inbox';
import { LowEnergyView } from './low-energy';
import { MatrixSection } from './matrix';
import { ProjectsPanel } from './projects-panel';
import { TodayColumn } from './today';
import { WaitingColumn } from './waiting';

function fechaLarga(tz: string) {
  return new Intl.DateTimeFormat('es', { timeZone: tz, weekday: 'long', day: 'numeric', month: 'long' }).format(new Date());
}

/** Sección que se abre con un toque y recuerda si la dejaste abierta. */
function Plegable({ titulo, cuenta, resaltar = false, children }: { titulo: string; cuenta: number; resaltar?: boolean; children: React.ReactNode }) {
  const key = `plegable:${titulo}`;
  const [open, setOpen] = useState(false);
  useEffect(() => { setOpen(localStorage.getItem(key) === '1'); }, [key]);
  function toggle() { const v = !open; setOpen(v); localStorage.setItem(key, v ? '1' : '0'); }
  return (
    <section className="rounded-xl border bg-card/40">
      <button onClick={toggle} aria-expanded={open} className="flex w-full items-center gap-2 px-4 py-3 text-left">
        <ChevronDown className={cn('size-4 text-muted-foreground transition-transform', !open && '-rotate-90')} />
        <span className="font-medium">{titulo}</span>
        <span className={cn('rounded-full px-2 text-xs tabular-nums', resaltar ? 'bg-primary text-primary-foreground' : 'text-muted-foreground')}>{cuenta}</span>
      </button>
      {open && <div className="px-4 pb-4 [&>section>header]:hidden">{children}</div>}
    </section>
  );
}

export function Dashboard() {
  const { api, data, derived, error } = useDashboard();

  if (error && !data) {
    return <p className="p-8 text-center text-muted-foreground">No pude cargar tus datos: {error}</p>;
  }
  if (!data || !derived) {
    return <div className="flex h-dvh items-center justify-center"><Loader2 className="size-5 animate-spin text-muted-foreground" /></div>;
  }

  async function setLowEnergy(on: boolean) {
    try {
      await api.updateSettings({ modo_baja_energia: on, modo_baja_energia_fecha: on ? derived!.today : null });
      if (on) toast('Modo suave activado. Sin culpa.');
    } catch (e) { toast.error((e as Error).message); }
  }

  const s = data.settings;
  return (
    <FocusProvider>
      <FocusBar />
      <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 pb-16 pt-6">
        <header className="flex items-center gap-3">
          <div className="min-w-0">
            <h1 className="text-sm font-semibold tracking-wide text-muted-foreground">FABI IMPARABLE</h1>
            <p className="first-letter:uppercase">{fechaLarga(s.timezone)}</p>
          </div>
          <div className="ml-auto flex items-center gap-1">
            {s.wa_estado !== 'conectado' && (
              <Button asChild size="sm" variant="ghost" className="text-warning">
                <Link href="/ajustes"><WifiOff /> WhatsApp</Link>
              </Button>
            )}
            {!derived.lowEnergy && (
              <Button size="sm" variant="ghost" onClick={() => setLowEnergy(true)} title="Mostrar solo una cosa fácil">
                <Feather /> Modo suave
              </Button>
            )}
            <Button asChild size="sm" variant="ghost">
              <Link href="/proyectos"><FolderOpen /> Proyectos</Link>
            </Button>
            <Button asChild size="icon" variant="ghost" aria-label="Ajustes">
              <Link href="/ajustes"><Settings /></Link>
            </Button>
          </div>
        </header>

        {derived.lowEnergy ? (
          <LowEnergyView micro={derived.micro} onExit={() => setLowEnergy(false)} />
        ) : (
          <>
            <TodayColumn slots={derived.slots} hechas={derived.hechasHoy} defaultMinutes={s.focus_minutos_default} projects={data.projects} />
            <BrainDrop projects={data.projects} />
            <CuentasSection cuentas={derived.cuentas.cuentas} />

            {/* Lo demás queda a un toque, para no saturar la pantalla */}
            <div className="flex flex-col gap-2">
              <Plegable titulo="Buzón" cuenta={data.inbox.length} resaltar={data.inbox.length > 0}>
                <InboxSection items={data.inbox} vertical />
              </Plegable>
              <Plegable titulo="Esperando respuesta" cuenta={derived.esperando.length}>
                <WaitingColumn tasks={derived.esperando} />
              </Plegable>
              {(derived.cuentas.sinCuenta.trabajo.length + derived.cuentas.sinCuenta.personal.length) > 0 && (
                <Plegable titulo="Otros proyectos" cuenta={derived.cuentas.sinCuenta.trabajo.length + derived.cuentas.sinCuenta.personal.length}>
                  <ProjectsPanel proyectos={derived.cuentas.sinCuenta} />
                </Plegable>
              )}
              <Plegable titulo="Todo lo demás, ordenado (matriz)" cuenta={derived.backlog.length}>
                <MatrixSection matriz={derived.matriz} projects={data.projects} hoyLleno={derived.hoyLleno} />
              </Plegable>
            </div>
          </>
        )}
      </div>
    </FocusProvider>
  );
}
