'use client';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { Archive, ArrowLeft, Check, History, Loader2, LogOut, Plus, QrCode, RotateCcw, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { NativeSelect } from '@/components/ui/native-select';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import type { HistoryScan, SettingsPatch, Template } from '@/lib/dashboard/types';
import type { UserSettings } from '@/lib/types';
import { getApi, useDashboard } from '@/lib/dashboard/use-dashboard';
import { cn } from '@/lib/utils';

const COLORES = ['#a1a1aa', '#7dd3c0', '#c4b5fd', '#fcd34d', '#fda4af', '#93c5fd'];

function Section({ title, description, children }: { title: string; description?: string; children: React.ReactNode }) {
  return (
    <section className="grid gap-4 border-b py-8 md:grid-cols-[14rem_1fr]">
      <div>
        <h2 className="font-semibold">{title}</h2>
        {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}
      </div>
      <div className="flex flex-col gap-4">{children}</div>
    </section>
  );
}

function Row({ label, htmlFor, hint, children }: { label: string; htmlFor?: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

function ToggleRow({ id, label, hint, checked, onChange }: { id: string; label: string; hint: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="flex items-start justify-between gap-4">
      <div>
        <Label htmlFor={id}>{label}</Label>
        <p className="mt-1 text-xs text-muted-foreground">{hint}</p>
      </div>
      <Switch id={id} checked={checked} onCheckedChange={onChange} />
    </div>
  );
}

function WhatsAppQr({ estado, linea = 'personal' }: { estado: string; linea?: 'personal' | 'empresa' }) {
  const { api } = useDashboard();
  const [qr, setQr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function load() {
    setBusy(true);
    try {
      const r = linea === 'empresa' ? await api.getQrLinea('empresa') : await api.getQr();
      if ('connected' in r) { setQr(null); toast.success('WhatsApp ya está conectado.'); } else setQr(r.qrBase64);
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  }

  // El QR caduca: mientras esté visible y no conecte, se renueva cada 20 s
  useEffect(() => {
    if (!qr || estado === 'conectado') return;
    const id = setInterval(load, 20_000);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [qr, estado]);

  useEffect(() => { if (estado === 'conectado') setQr(null); }, [estado]);

  return (
    <div className="flex flex-col items-start gap-3">
      {qr && (
        <div className="rounded-xl bg-white p-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={qr.startsWith('data:') ? qr : `data:image/png;base64,${qr}`} alt="Código QR de WhatsApp" className="size-56" />
        </div>
      )}
      {qr && <p className="text-xs text-muted-foreground">WhatsApp → Dispositivos vinculados → Vincular un dispositivo.</p>}
      <Button variant="secondary" onClick={load} disabled={busy}>
        {busy ? <Loader2 className="animate-spin" /> : qr ? <RotateCcw /> : <QrCode />} {qr ? 'Renovar QR' : 'Mostrar QR'}
      </Button>
    </div>
  );
}

/** Segundo WhatsApp: el de la empresa, para escribir a los brokers. Es una copia del puente en Railway. */
function WhatsAppEmpresa({ s, reload }: { s: UserSettings; reload: () => Promise<void> }) {
  const api = getApi();
  const [url, setUrl] = useState(s.wa_empresa_url ?? '');
  const [motivo, setMotivo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [conectando, setConectando] = useState(false);
  const estado = s.wa_empresa_estado ?? 'desconectado';
  const listo = !!s.wa_empresa_url && !!s.wa_empresa_instance;

  async function revisar() {
    setBusy(true);
    try { const r = await api.syncWhatsApp('empresa'); setMotivo(r.motivo); await reload(); }
    catch { /* se queda el estado guardado */ } finally { setBusy(false); }
  }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (listo) revisar(); }, []);
  // Mientras esperas escanear el QR, reviso cada 8 s para que cambie solo a "Conectado"
  useEffect(() => {
    if (!listo || estado === 'conectado') return;
    const id = setInterval(revisar, 8_000);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listo, estado]);

  async function conectar() {
    setConectando(true);
    try { await api.conectarEmpresa(url); toast.success('Listo. Ahora escanea el QR con el teléfono de la empresa.'); await revisar(); }
    catch (e) { toast.error((e as Error).message, { duration: 10000 }); } finally { setConectando(false); }
  }

  return (
    <Section title="WhatsApp de la empresa" description="Para escribirles a los brokers y seguir el estatus de cada espacio. Tus notas siguen en tu WhatsApp personal.">
      <div className="flex items-center gap-2 text-sm">
        Estado: {estado === 'conectado' ? <Badge>Conectado</Badge> : estado === 'esperando_qr' ? <Badge variant="warning">Esperando QR</Badge> : <Badge variant="destructive">Desconectado</Badge>}
        {listo && (
          <Button size="sm" variant="ghost" onClick={revisar} disabled={busy}>
            {busy ? <Loader2 className="animate-spin" /> : <RotateCcw />} Revisar
          </Button>
        )}
      </div>
      {motivo && <p className="text-sm text-warning">{motivo}</p>}
      {estado !== 'conectado' && (
        <>
          <div className="flex items-end gap-2">
            <Row label="Dirección del puente de la empresa" htmlFor="url-emp" hint="La copias de Railway: algo como waha-empresa.up.railway.app">
              <Input id="url-emp" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="waha-empresa.up.railway.app" inputMode="url" autoCapitalize="off" autoCorrect="off" />
            </Row>
            <Button onClick={conectar} disabled={conectando || !url.trim()}>
              {conectando ? <Loader2 className="animate-spin" /> : <QrCode />} Conectar
            </Button>
          </div>
          {listo && <WhatsAppQr estado={estado} linea="empresa" />}
        </>
      )}
      <p className="text-xs text-muted-foreground">
        Cuando está conectado, los primeros mensajes a brokers y números nuevos salen desde este WhatsApp (siempre con tu OK en el Buzón).
      </p>
    </Section>
  );
}

function HistoryReview({ disabledReason }: { disabledReason: string | null }) {
  const disabled = !!disabledReason;
  const { api } = useDashboard();
  const [ultimo, setUltimo] = useState<HistoryScan | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => { api.lastHistoryScan().then(setUltimo).catch(() => {}); }, [api]);

  async function run() {
    setBusy(true);
    try {
      const r = await api.scanHistory();
      toast.success(r.pendientesCreados === 0
        ? `Revisé ${r.chatsRevisados} chats y no encontré pendientes nuevos. 🌿`
        : `Revisé ${r.chatsRevisados} chats: ${r.pendientesCreados} pendientes nuevos, todos como no urgentes.`, { duration: 8000 });
      setUltimo(await api.lastHistoryScan());
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  }

  const fecha = (iso: string) => new Intl.DateTimeFormat('es', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso));

  return (
    <div className="flex flex-col items-start gap-3">
      <Button variant="secondary" onClick={run} disabled={busy || disabled}>
        {busy ? <Loader2 className="animate-spin" /> : <History />} {busy ? 'Revisando… (hasta 2 min)' : 'Revisar mis últimos 30 días'}
      </Button>
      {disabledReason && <p className="text-xs text-muted-foreground">{disabledReason}</p>}
      {ultimo && (
        <p className="text-xs text-muted-foreground">
          Última revisión: {fecha(ultimo.iniciado_at)} ·{' '}
          {ultimo.estado === 'terminado' && `${ultimo.chats_revisados} chats, ${ultimo.pendientes_creados} pendientes nuevos`}
          {ultimo.estado === 'en_curso' && 'en curso'}
          {ultimo.estado === 'error' && `no se pudo terminar: ${ultimo.error}`}
        </p>
      )}
    </div>
  );
}

function TemplateEditor({ t, onSaved }: { t: Template | null; onSaved: () => void }) {
  const { api } = useDashboard();
  const [nombre, setNombre] = useState(t?.nombre ?? '');
  const [preguntas, setPreguntas] = useState((t?.preguntas ?? []).join('\n'));
  const [busy, setBusy] = useState(false);
  const cambiado = nombre.trim() !== (t?.nombre ?? '') || preguntas.trim() !== (t?.preguntas ?? []).join('\n');

  async function save() {
    setBusy(true);
    try {
      await api.saveTemplate({ id: t?.id, nombre, preguntas: preguntas.split('\n') });
      toast.success('Plantilla guardada.');
      if (!t) { setNombre(''); setPreguntas(''); }
      onSaved();
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  }

  async function remove() {
    if (!t) return;
    setBusy(true);
    try { await api.deleteTemplate(t.id); onSaved(); } catch (e) { toast.error((e as Error).message); setBusy(false); }
  }

  return (
    <div className="flex flex-col gap-2 rounded-xl border bg-card p-3">
      <div className="flex gap-2">
        <Input value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder="Nombre, ej. Local" aria-label="Nombre de la plantilla" maxLength={40} />
        {t && (
          <Button size="icon" variant="ghost" aria-label={`Borrar ${t.nombre}`} title="Borrar" onClick={remove} disabled={busy}><Trash2 /></Button>
        )}
      </div>
      <Textarea value={preguntas} onChange={(e) => setPreguntas(e.target.value)} rows={4} aria-label="Preguntas, una por línea"
        placeholder={'Una pregunta por línea, ej.:\n¿Sigue disponible?\n¿Qué uso de suelo tiene?'} />
      {(cambiado || !t) && (
        <Button size="sm" variant="secondary" className="self-start" onClick={save} disabled={busy || !nombre.trim() || !preguntas.trim()}>
          {busy ? <Loader2 className="animate-spin" /> : t ? <Check /> : <Plus />} {t ? 'Guardar plantilla' : 'Agregar plantilla'}
        </Button>
      )}
    </div>
  );
}

function Templates() {
  const { api } = useDashboard();
  const [list, setList] = useState<Template[] | null>(null);
  const load = () => api.listTemplates().then(setList).catch(() => setList([]));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [api]);
  if (!list) return <Loader2 className="size-4 animate-spin text-muted-foreground" />;
  return (
    <div className="flex flex-col gap-3">
      {list.map((t) => <TemplateEditor key={`${t.id}-${t.nombre}-${t.preguntas.join('|')}`} t={t} onSaved={load} />)}
      <TemplateEditor key={`nueva-${list.length}`} t={null} onSaved={load} />
    </div>
  );
}

export function SettingsPage() {
  const { api, data, reload } = useDashboard();
  const [motivoWa, setMotivoWa] = useState<string | null>(null);
  const [revisandoWa, setRevisandoWa] = useState(false);
  const [form, setForm] = useState<SettingsPatch | null>(null);
  const [saving, setSaving] = useState(false);
  const [nuevo, setNuevo] = useState('');
  const zonas = useMemo(() => (typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('timeZone') : []), []);

  useEffect(() => {
    if (!data || form) return;
    const s = data.settings;
    const navegador = Intl.DateTimeFormat().resolvedOptions().timeZone;
    setForm({
      display_name: s.display_name ?? '',
      timezone: s.timezone === 'UTC' ? navegador : s.timezone, // primer uso: proponer la del navegador
      morning_briefing_time: s.morning_briefing_time.slice(0, 5),
      briefing_activo: s.briefing_activo,
      tono_respuestas: s.tono_respuestas,
      firma: s.firma ?? '',
      focus_minutos_default: s.focus_minutos_default,
      wa_provider: s.wa_provider,
      wa_instance_name: s.wa_instance_name ?? '',
      aprobar_por_whatsapp: s.aprobar_por_whatsapp,
      detectar_promesas: s.detectar_promesas,
    });
  }, [data, form]);

  // El estado se pregunta al puente al abrir Ajustes (no depende de que llegue el webhook)
  async function revisarWhatsApp() {
    setRevisandoWa(true);
    try {
      const r = await api.syncWhatsApp();
      setMotivoWa(r.motivo);
      await reload();
    } catch { /* se queda el estado guardado */ } finally { setRevisandoWa(false); }
  }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { revisarWhatsApp(); }, []);

  if (!data || !form) {
    return <div className="flex h-dvh items-center justify-center"><Loader2 className="size-5 animate-spin text-muted-foreground" /></div>;
  }

  const set = <K extends keyof SettingsPatch>(k: K, v: SettingsPatch[K]) => setForm((f) => ({ ...f!, [k]: v }));
  const s = data.settings;

  async function save() {
    setSaving(true);
    try {
      await api.updateSettings({
        ...form,
        firma: form!.firma?.trim() || null,
        display_name: form!.display_name?.trim() || null,
        wa_instance_name: form!.wa_instance_name?.trim() || null,
      });
      toast.success('Guardado.');
      revisarWhatsApp();
    } catch (e) { toast.error((e as Error).message); } finally { setSaving(false); }
  }

  async function addProject(e: React.FormEvent) {
    e.preventDefault();
    if (!nuevo.trim()) return;
    try {
      await api.createProject(nuevo.trim(), COLORES[data!.projects.length % COLORES.length]);
      setNuevo('');
    } catch (err) { toast.error((err as Error).message); }
  }

  const estadoBadge = s.wa_estado === 'conectado'
    ? <Badge>Conectado</Badge>
    : s.wa_estado === 'esperando_qr' ? <Badge variant="warning">Esperando QR</Badge> : <Badge variant="destructive">Desconectado</Badge>;

  return (
    <div className="mx-auto max-w-3xl px-4 pb-24 pt-6">
      <header className="flex items-center gap-2">
        <Button asChild size="icon" variant="ghost" aria-label="Volver"><Link href="/"><ArrowLeft /></Link></Button>
        <h1 className="text-xl font-semibold">Ajustes</h1>
      </header>

      <Section title="WhatsApp" description="El puente (Evolution API o WAHA) conecta tu número.">
        <div className="flex items-center gap-2 text-sm">
          Estado: {estadoBadge}
          <Button size="sm" variant="ghost" onClick={revisarWhatsApp} disabled={revisandoWa}>
            {revisandoWa ? <Loader2 className="animate-spin" /> : <RotateCcw />} Revisar
          </Button>
        </div>
        {motivoWa && <p className="text-sm text-warning">{motivoWa}</p>}
        <div className="grid gap-4 sm:grid-cols-2">
          <Row label="Proveedor" htmlFor="prov">
            <NativeSelect id="prov" value={form.wa_provider} onChange={(e) => set('wa_provider', e.target.value as 'evolution' | 'waha')}>
              <option value="evolution">Evolution API</option>
              <option value="waha">WAHA</option>
            </NativeSelect>
          </Row>
          <Row label="Nombre de la instancia o sesión" htmlFor="inst" hint="Igual que en el puente.">
            <Input id="inst" value={form.wa_instance_name ?? ''} onChange={(e) => set('wa_instance_name', e.target.value)} />
          </Row>
        </div>
        {s.wa_estado !== 'conectado' && <WhatsAppQr estado={s.wa_estado} />}
      </Section>

      <WhatsAppEmpresa s={s} reload={reload} />

      <Section
        title="Historial"
        description="Busca en tus chats de los últimos 30 días lo que quedó pendiente: mensajes sin contestar, promesas tuyas y cosas que esperas de otros."
      >
        <HistoryReview
          disabledReason={s.wa_provider !== 'waha' ? 'Por ahora solo funciona con WAHA.' : s.wa_estado !== 'conectado' ? 'Primero conecta WhatsApp.' : null}
        />
        <p className="text-xs text-muted-foreground">
          Todo entra como <strong>no urgente</strong> (Backlog o Esperando respuesta), nunca a Hoy ni al resumen de la mañana.
          Revisa hasta 40 chats sin grupos; cuesta unos centavos de OpenAI. Si la corres otra vez, no repite pendientes.
        </p>
      </Section>

      <Section title="Resumen matutino" description="Tu Top 3, hasta 2 seguimientos y el buzón, en tu chat propio.">
        <ToggleRow id="brief" label="Enviar resumen cada mañana" hint="Llega con 🤖 al inicio." checked={!!form.briefing_activo} onChange={(v) => set('briefing_activo', v)} />
        <div className="grid gap-4 sm:grid-cols-2">
          <Row label="Hora" htmlFor="hora">
            <Input id="hora" type="time" value={form.morning_briefing_time ?? '07:30'} onChange={(e) => set('morning_briefing_time', e.target.value)} />
          </Row>
          <Row label="Zona horaria" htmlFor="tz">
            <NativeSelect id="tz" value={form.timezone} onChange={(e) => set('timezone', e.target.value)}>
              {(zonas.includes(form.timezone!) ? zonas : [form.timezone!, ...zonas]).map((z) => <option key={z} value={z}>{z}</option>)}
            </NativeSelect>
          </Row>
        </div>
        <Row label="Cómo te llamo" htmlFor="nombre">
          <Input id="nombre" value={form.display_name ?? ''} onChange={(e) => set('display_name', e.target.value)} placeholder="Fabi" />
        </Row>
      </Section>

      <Section title="Respuestas" description="Cómo suenan los borradores del Buzón.">
        <Row label="Tono" htmlFor="tono" hint="Ej.: cálido, breve y directo. Los borradores siempre van en el idioma de quien te escribe.">
          <Textarea id="tono" value={form.tono_respuestas ?? ''} onChange={(e) => set('tono_respuestas', e.target.value)} rows={2} />
        </Row>
        <Row label="Firma (opcional)" htmlFor="firma">
          <Input id="firma" value={form.firma ?? ''} onChange={(e) => set('firma', e.target.value)} placeholder="— Fabi" />
        </Row>
        <ToggleRow id="aprobarwa" label="Aprobar lo urgente desde WhatsApp" hint='Te llega al chat propio con una letra: "ok A", "editar A tu texto" o "no A".'
          checked={!!form.aprobar_por_whatsapp} onChange={(v) => set('aprobar_por_whatsapp', v)} />
        <ToggleRow id="promesas" label="Detectar promesas y esperas" hint='Si escribes "te lo mando mañana" se crea la tarea; si pides algo, se crea un seguimiento.'
          checked={!!form.detectar_promesas} onChange={(v) => set('detectar_promesas', v)} />
      </Section>

      <Section
        title="Contactar"
        description='Manda a tu chat propio una foto o un número con "contáctalo para el local" y te preparo el primer mensaje con estas preguntas. Cada plantilla se guarda con su propio botón.'
      >
        <Templates />
      </Section>

      <Section title="Foco" description="Duración preferida del temporizador.">
        <div className="flex gap-2" role="radiogroup" aria-label="Minutos de foco">
          {[15, 25].map((m) => (
            <Button key={m} role="radio" aria-checked={form.focus_minutos_default === m}
              variant={form.focus_minutos_default === m ? 'secondary' : 'ghost'} onClick={() => set('focus_minutos_default', m)}>
              {form.focus_minutos_default === m && <Check />} {m} min
            </Button>
          ))}
        </div>
      </Section>

      <div className="sticky bottom-4 mt-6 flex justify-end">
        <Button size="lg" onClick={save} disabled={saving} className="shadow-lg">
          {saving && <Loader2 className="animate-spin" />} Guardar cambios
        </Button>
      </div>

      <Section title="Proyectos" description="La IA los usa para ordenar tus notas. Se guardan al momento.">
        <ul className="flex flex-col divide-y rounded-xl border bg-card">
          {data.projects.filter((p) => !p.archivado).map((p) => (
            <li key={p.id} className="flex items-center gap-2 px-3 py-2">
              <button
                aria-label={`Cambiar color de ${p.nombre}`}
                className="size-4 shrink-0 rounded-full ring-offset-2 ring-offset-card hover:ring-2 hover:ring-ring"
                style={{ background: p.color }}
                onClick={() => api.updateProject(p.id, { color: COLORES[(COLORES.indexOf(p.color) + 1) % COLORES.length] })}
              />
              <Input
                defaultValue={p.nombre}
                aria-label="Nombre del proyecto"
                className="h-8 border-transparent bg-transparent px-1 focus-visible:border-input"
                onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== p.nombre) api.updateProject(p.id, { nombre: v }).catch((err) => toast.error(err.message)); }}
              />
              <Button size="icon" variant="ghost" aria-label={`Archivar ${p.nombre}`} title="Archivar" onClick={() => api.updateProject(p.id, { archivado: true })}>
                <Archive />
              </Button>
            </li>
          ))}
          {data.projects.filter((p) => !p.archivado).length === 0 && <li className="px-3 py-3 text-sm text-muted-foreground">Aún no hay proyectos.</li>}
        </ul>
        <form onSubmit={addProject} className="flex gap-2">
          <Input value={nuevo} onChange={(e) => setNuevo(e.target.value)} placeholder="Nuevo proyecto" aria-label="Nuevo proyecto" maxLength={60} />
          <Button type="submit" variant="secondary" disabled={!nuevo.trim()}><Plus /> Agregar</Button>
        </form>
        {data.projects.some((p) => p.archivado) && (
          <details className="text-sm text-muted-foreground">
            <summary className="cursor-pointer">Archivados</summary>
            <ul className="mt-2 flex flex-col gap-1">
              {data.projects.filter((p) => p.archivado).map((p) => (
                <li key={p.id} className="flex items-center gap-2">
                  {p.nombre}
                  <Button size="sm" variant="link" onClick={() => api.updateProject(p.id, { archivado: false })}>Restaurar</Button>
                </li>
              ))}
            </ul>
          </details>
        )}
      </Section>

      <div className={cn('pt-8')}>
        <Button variant="ghost" onClick={() => api.signOut()}><LogOut /> Cerrar sesión</Button>
      </div>
    </div>
  );
}
