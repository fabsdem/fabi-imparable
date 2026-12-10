'use client';
import Link from 'next/link';
import { Feather, FolderOpen, Loader2, Settings, WifiOff } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { useDashboard } from '@/lib/dashboard/use-dashboard';
import { BrainDrop } from './brain-drop';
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
      <div className="mx-auto flex max-w-7xl flex-col gap-6 px-4 pb-16 pt-6">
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
          <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
            <div className="flex min-w-0 flex-col gap-6">
              <TodayColumn slots={derived.slots} hechas={derived.hechasHoy} defaultMinutes={s.focus_minutos_default} projects={data.projects} />
              <BrainDrop projects={data.projects} />
              <MatrixSection matriz={derived.matriz} projects={data.projects} hoyLleno={derived.hoyLleno} />
            </div>
            <aside className="flex min-w-0 flex-col gap-6">
              <ProjectsPanel proyectos={derived.proyectos} />
              <InboxSection items={data.inbox} vertical />
              <WaitingColumn tasks={derived.esperando} />
            </aside>
          </div>
        )}
      </div>
    </FocusProvider>
  );
}
