'use client';
import { useState } from 'react';
import { ArrowRightLeft, Check, Inbox, Loader2, MessageCircle, Mic, Pencil, UserPlus, X } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';
import type { InboxAction, InboxItem } from '@/lib/dashboard/types';
import { getApi } from '@/lib/dashboard/use-dashboard';

const PLACEHOLDER = /\[[^\]]{1,30}\]/;

function hace(iso: string) {
  const min = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (min < 60) return `hace ${Math.max(1, min)} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `hace ${h} h`;
  return `hace ${Math.round(h / 24)} d`;
}

function InboxCard({ item, vertical = false }: { item: InboxItem; vertical?: boolean }) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(item.borrador ?? '');
  const [busy, setBusy] = useState<string | null>(null);
  const [leaving, setLeaving] = useState(false);
  const nuevo = item.tipo_buzon === 'contacto_nuevo';
  const original = nuevo ? item.motivo_ia ?? '' : item.texto_original ?? item.transcripcion ?? '';
  const huecos = PLACEHOLDER.test(editing ? text : item.borrador ?? '');
  const quien = item.sender_nombre ?? 'Contacto';

  async function run(a: InboxAction, ok: string) {
    setBusy(a.action);
    try {
      await getApi().inbox(a);
      setLeaving(true);
      toast.success(ok);
    } catch (e) {
      toast.error((e as Error).message);
      setBusy(null);
    }
  }

  return (
    <article className={cn('flex w-full flex-col gap-3 rounded-xl border bg-card p-4 transition-all duration-300', !vertical && 'md:w-[22rem] md:shrink-0', leaving && 'scale-95 opacity-0')}>
      <header className="flex items-center gap-2">
        {item.prioridad === 'alta' && <span className="size-2 rounded-full bg-warning" aria-label="Prioridad alta" />}
        {nuevo && <UserPlus className="size-4 shrink-0 text-primary" aria-label="Contacto nuevo" />}
        <span className="font-medium">{quien}</span>
        <span className="text-xs text-muted-foreground">{hace(item.recibido_at)}</span>
        {item.codigo_wa && (
          <Badge variant="outline" className="ml-auto" title={`En WhatsApp responde "ok ${item.codigo_wa}"`}>
            <MessageCircle /> {item.codigo_wa}
          </Badge>
        )}
      </header>

      {nuevo && <p className="-mt-1 text-xs text-muted-foreground">Primer mensaje · no se envía hasta que lo apruebes</p>}
      {original && <blockquote className="line-clamp-4 border-l-2 pl-3 text-sm text-muted-foreground">
        {item.transcripcion && !item.texto_original && <Mic className="mr-1 inline size-3.5" />}
        {original}
      </blockquote>}

      {editing ? (
        <Textarea value={text} onChange={(e) => setText(e.target.value)} autoFocus rows={nuevo ? 7 : 3} aria-label="Respuesta" />
      ) : (
        <p className="whitespace-pre-line rounded-lg bg-secondary px-3 py-2 text-[15px] leading-snug">
          {(item.borrador ?? '').split(/(\[[^\]]{1,30}\])/).map((part, i) =>
            PLACEHOLDER.test(part) ? <mark key={i} className="rounded bg-warning/20 px-0.5 text-warning">{part}</mark> : part,
          )}
        </p>
      )}
      {item.motivo_ia && !editing && !nuevo && <p className="text-xs text-muted-foreground">{item.motivo_ia}</p>}
      {huecos && <p className="text-xs text-warning">Completa lo que está entre corchetes antes de enviar.</p>}
      {item.error_detalle && <p className="text-xs text-destructive">El último envío falló. Puedes intentar otra vez.</p>}

      <footer className="mt-auto flex flex-wrap gap-1.5">
        {editing ? (
          <>
            <Button size="sm" disabled={!!busy || huecos || !text.trim()} onClick={() => run({ action: 'edit', incomingId: item.id, text }, `Enviado a ${quien}.`)}>
              {busy === 'edit' ? <Loader2 className="animate-spin" /> : <Check />} Enviar
            </Button>
            <Button size="sm" variant="ghost" onClick={() => { setEditing(false); setText(item.borrador ?? ''); }}>Cancelar</Button>
          </>
        ) : (
          <>
            <Button size="sm" disabled={!!busy || huecos || !item.borrador} onClick={() => run({ action: 'approve', incomingId: item.id }, `Enviado a ${quien}.`)}>
              {busy === 'approve' ? <Loader2 className="animate-spin" /> : <Check />} Aprobar y enviar
            </Button>
            <Button size="sm" variant="secondary" onClick={() => setEditing(true)} disabled={!!busy}>
              <Pencil /> Editar
            </Button>
          </>
        )}
        {!editing && (
          <div className="ml-auto flex gap-1">
            <Button
              size="icon" variant="ghost" disabled={!!busy}
              title={item.sugerencia_tarea ? `Convertir en tarea: ${item.sugerencia_tarea.titulo}` : 'Convertir en seguimiento'}
              aria-label="Convertir en tarea o seguimiento"
              onClick={() => run({
                action: 'convert', incomingId: item.id,
                task: item.sugerencia_tarea ?? { tipo: 'seguimiento', titulo: `Responder a ${quien}`, primer_paso: `Abrir el chat de ${quien}` },
              }, item.sugerencia_tarea ? 'Convertido en tarea.' : 'Convertido en seguimiento.')}
            >
              <ArrowRightLeft />
            </Button>
            <Button size="icon" variant="ghost" disabled={!!busy} aria-label="Descartar" title="Descartar"
              onClick={() => run({ action: 'discard', incomingId: item.id }, 'Descartado.')}>
              <X />
            </Button>
          </div>
        )}
      </footer>
    </article>
  );
}

export function InboxSection({ items, vertical = false }: { items: InboxItem[]; vertical?: boolean }) {
  return (
    <section aria-labelledby="buzon-title" className="flex flex-col gap-3">
      <header className="flex items-baseline gap-2">
        <h2 id="buzon-title" className="text-lg font-semibold">{vertical ? 'Buzón' : 'Buzón de aprobación'}</h2>
        {items.length > 0 && <span className="text-sm text-muted-foreground tabular-nums">{items.length}</span>}
      </header>
      {items.length === 0 ? (
        <p className="flex items-center gap-2 text-sm text-muted-foreground"><Inbox className="size-4" /> Nada por responder. Todo en orden.</p>
      ) : (
        <div className={vertical ? 'flex flex-col gap-3' : '-mx-4 flex flex-col gap-3 px-4 md:flex-row md:overflow-x-auto md:pb-2'}>
          {items.map((i) => <InboxCard key={i.id} item={i} vertical={vertical} />)}
        </div>
      )}
    </section>
  );
}
