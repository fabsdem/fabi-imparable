'use client';
/**
 * Focus Timer (15 o 25 min). Uno solo activo a la vez, guardado en localStorage
 * para que sobreviva a recargas. Al terminar: sonido suave, aviso y suma minutos a la tarea.
 */
import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { Pause, Play, Square, Timer } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { getApi } from '@/lib/dashboard/use-dashboard';

interface FocusState {
  taskId: string;
  titulo: string;
  minutes: number;
  endsAt: number | null;      // null = en pausa
  remainingMs: number;        // válido cuando está en pausa
}

interface FocusCtx {
  state: FocusState | null;
  start(taskId: string, titulo: string, minutes: number): void;
  toggle(): void;
  stop(): void;
}

const Ctx = createContext<FocusCtx | null>(null);
const KEY = 'fabi.focus';

export function useFocus() {
  const c = useContext(Ctx);
  if (!c) throw new Error('useFocus fuera de FocusProvider');
  return c;
}

function chime() {
  try {
    const ac = new AudioContext();
    [523.25, 659.25].forEach((f, i) => {
      const o = ac.createOscillator();
      const g = ac.createGain();
      o.frequency.value = f;
      o.type = 'sine';
      g.gain.setValueAtTime(0.0001, ac.currentTime + i * 0.25);
      g.gain.exponentialRampToValueAtTime(0.15, ac.currentTime + i * 0.25 + 0.03);
      g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + i * 0.25 + 0.9);
      o.connect(g).connect(ac.destination);
      o.start(ac.currentTime + i * 0.25);
      o.stop(ac.currentTime + i * 0.25 + 1);
    });
    navigator.vibrate?.(200);
  } catch { /* sin audio: no pasa nada */ }
}

export function remainingOf(s: FocusState, now = Date.now()) {
  return s.endsAt ? Math.max(0, s.endsAt - now) : s.remainingMs;
}

export function fmt(ms: number) {
  const total = Math.ceil(ms / 1000);
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

export function FocusProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<FocusState | null>(null);
  const [, tick] = useState(0);

  useEffect(() => {
    const raw = localStorage.getItem(KEY);
    if (raw) setState(JSON.parse(raw));
  }, []);

  const save = useCallback((s: FocusState | null) => {
    setState(s);
    if (s) localStorage.setItem(KEY, JSON.stringify(s));
    else localStorage.removeItem(KEY);
  }, []);

  useEffect(() => {
    if (!state?.endsAt) { document.title = 'FABI IMPARABLE'; return; }
    const id = setInterval(() => {
      const left = remainingOf(state);
      document.title = `${fmt(left)} · ${state.titulo}`;
      tick((x) => x + 1);
      if (left <= 0) {
        clearInterval(id);
        chime();
        getApi().addFocusMinutes(state.taskId, state.minutes).catch(() => {});
        toast.success(`${state.minutes} min de foco en "${state.titulo}". ¿Seguiste o lo dejas aquí? Las dos están bien.`, { duration: 10000 });
        save(null);
      }
    }, 500);
    return () => clearInterval(id);
  }, [state, save]);

  const value: FocusCtx = {
    state,
    start: (taskId, titulo, minutes) => {
      if (state) {
        value.stop();
        toast(`Cambié el foco a "${titulo}".`);
      }
      save({ taskId, titulo, minutes, endsAt: Date.now() + minutes * 60_000, remainingMs: minutes * 60_000 });
    },
    toggle: () => {
      if (!state) return;
      save(state.endsAt
        ? { ...state, endsAt: null, remainingMs: remainingOf(state) }
        : { ...state, endsAt: Date.now() + state.remainingMs });
    },
    stop: () => {
      if (!state) return;
      // Los minutos completos que sí se hicieron también cuentan
      const done = Math.floor((state.minutes * 60_000 - remainingOf(state)) / 60_000);
      if (done > 0) getApi().addFocusMinutes(state.taskId, done).catch(() => {});
      save(null);
    },
  };

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/** Barra fija mientras hay un bloque de foco activo. */
export function FocusBar() {
  const { state, toggle, stop } = useFocus();
  if (!state) return null;
  const left = remainingOf(state);
  const pct = 100 - (left / (state.minutes * 60_000)) * 100;
  return (
    <div className="sticky top-0 z-20 border-b bg-background/95 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-2">
        <Timer className="size-4 text-primary" />
        <span className="font-mono text-lg tabular-nums">{fmt(left)}</span>
        <span className="truncate text-sm text-muted-foreground">{state.titulo}</span>
        <div className="ml-auto flex gap-1">
          <Button size="icon" variant="ghost" onClick={toggle} aria-label={state.endsAt ? 'Pausar' : 'Seguir'}>
            {state.endsAt ? <Pause /> : <Play />}
          </Button>
          <Button size="icon" variant="ghost" onClick={stop} aria-label="Terminar bloque">
            <Square />
          </Button>
        </div>
      </div>
      <div className="h-0.5 bg-primary/70 transition-[width] duration-500" style={{ width: `${pct}%` }} />
    </div>
  );
}
