'use client';
import { useState } from 'react';
import { Bell, Check, Copy, Loader2, MessageSquareReply } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import type { DashTask } from '@/lib/dashboard/types';
import { daysSince, getApi } from '@/lib/dashboard/use-dashboard';

function WaitingItem({ task }: { task: DashTask }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState(task.recordatorio_borrador ?? '');
  const [busy, setBusy] = useState(false);
  const dias = daysSince(task.esperando_desde);
  const respondio = !!task.contacto_respondio_at;

  async function send() {
    setBusy(true);
    try {
      await getApi().remind(task.id, text);
      toast.success(`Recordatorio enviado a ${task.contacto_nombre ?? 'tu contacto'}.`);
      setOpen(false);
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  }

  async function copy() {
    await navigator.clipboard.writeText(text);
    toast('Copiado. Pégalo en el chat.');
  }

  async function close() {
    try {
      await getApi().closeFollowup(task.id);
      toast.success('Cerrado. Uno menos esperando.');
    } catch (e) { toast.error((e as Error).message); }
  }

  return (
    <li className="rounded-xl border bg-card p-3">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <p className="text-sm text-muted-foreground">
            {task.contacto_nombre ?? 'Sin contacto'}
            {task.origen === 'historial' && <span className="text-xs"> · del historial</span>}
          </p>
          <p className="font-medium leading-snug">{task.titulo}</p>
        </div>
        <Badge variant={dias >= 3 ? 'warning' : 'secondary'} title={`${dias} días sin respuesta`}>
          {dias} d
        </Badge>
      </div>
      {respondio && (
        <p className="mt-2 flex items-center gap-1.5 text-xs text-primary">
          <MessageSquareReply className="size-3.5" /> Te respondió. ¿Lo cierras?
        </p>
      )}
      {task.recordatorios_enviados > 0 && (
        <p className="mt-1 text-xs text-muted-foreground">Recordatorios enviados: {task.recordatorios_enviados}</p>
      )}

      {open && (
        <div className="mt-3 flex flex-col gap-2">
          <Textarea value={text} onChange={(e) => setText(e.target.value)} rows={2} aria-label="Recordatorio" />
          <div className="flex gap-1.5">
            {task.contacto_jid ? (
              <Button size="sm" onClick={send} disabled={busy || !text.trim()}>
                {busy ? <Loader2 className="animate-spin" /> : <Bell />} Enviar
              </Button>
            ) : (
              <Button size="sm" onClick={copy} disabled={!text.trim()}><Copy /> Copiar</Button>
            )}
            <Button size="sm" variant="ghost" onClick={() => setOpen(false)}>Cancelar</Button>
          </div>
        </div>
      )}

      {!open && (
        <div className="mt-2 flex gap-1.5">
          <Button size="sm" variant={respondio ? 'ghost' : 'secondary'} onClick={() => setOpen(true)}>
            <Bell /> Recordar
          </Button>
          <Button size="sm" variant={respondio ? 'default' : 'ghost'} onClick={close}>
            <Check /> Cerrar
          </Button>
        </div>
      )}
    </li>
  );
}

export function WaitingColumn({ tasks }: { tasks: DashTask[] }) {
  return (
    <section aria-labelledby="esperando-title" className="flex flex-col gap-3">
      <header className="flex items-baseline justify-between">
        <h2 id="esperando-title" className="text-lg font-semibold">Esperando respuesta</h2>
        <span className="text-sm text-muted-foreground tabular-nums">{tasks.length}</span>
      </header>
      {tasks.length === 0 ? (
        <p className="text-sm text-muted-foreground">No estás esperando a nadie.</p>
      ) : (
        <ul className="flex flex-col gap-2">{tasks.map((t) => <WaitingItem key={t.id} task={t} />)}</ul>
      )}
    </section>
  );
}
