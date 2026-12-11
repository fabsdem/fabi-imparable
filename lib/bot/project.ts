/**
 * Proyectos desde un mensaje: "búscalo" / "haz proyecto" → proyecto con ficha,
 * UN siguiente paso y opciones (de la búsqueda web o de fotos) con estado.
 * Nunca contacta a nadie solo: "contacta 1 3" prepara borradores en el Buzón.
 */
import { supabaseAdmin } from '@/lib/supabase/admin';
import { projectFromMessage, searchOptions } from '@/lib/ai/openai';
import type { UserCtx } from '@/lib/types';
import { promoteToToday } from './db';
import { handleContactRequest } from './contact';
import { activeCuentas } from './notes';

const db = () => supabaseAdmin();

const COLORES = ['#7dd3c0', '#c4b5fd', '#fcd34d', '#fda4af', '#93c5fd', '#a1a1aa'];
/** "búscalo" se aplica a la nota anterior solo si es reciente */
export const ULTIMA_NOTA_MINUTOS = 30;
export const MAX_OPCIONES_RESPUESTA = 6;
export const AREAS_INFO = 'trabajo = CREX (clientes, locales, propiedades, rentas, ventas, comisiones, juntas); personal = casa, salud, familia, dinero propio, trámites propios, ocio';

export interface Opcion {
  id: string; numero: number; titulo: string; resumen: string | null; precio: string | null;
  url: string | null; telefono: string | null; contacto_nombre: string | null; estado: string;
  incoming_message_id: string | null;
}

/** Guarda la última nota del chat propio para que "búscalo" sepa de qué hablas. */
export async function rememberNote(ctx: UserCtx, texto: string, messageId: string) {
  await db().from('user_settings').update({
    ultima_nota_texto: texto.slice(0, 4000), ultima_nota_message_id: messageId, ultima_nota_at: new Date().toISOString(),
  }).eq('user_id', ctx.userId);
}

/** Texto de la nota anterior si tiene menos de 30 min; si no, null. */
export function recentNote(s: { ultima_nota_texto?: string | null; ultima_nota_at?: string | null }, now = new Date()) {
  if (!s.ultima_nota_texto || !s.ultima_nota_at) return null;
  const min = (now.getTime() - new Date(s.ultima_nota_at).getTime()) / 60000;
  return min <= ULTIMA_NOTA_MINUTOS ? s.ultima_nota_texto : null;
}

/** "Local para Ana" ya existe → "Local para Ana 2". */
export function uniqueName(nombre: string, existentes: string[]): string {
  const base = nombre.trim().slice(0, 55) || 'Proyecto nuevo';
  const usados = new Set(existentes.map((e) => e.toLowerCase()));
  if (!usados.has(base.toLowerCase())) return base;
  for (let i = 2; i < 50; i++) if (!usados.has(`${base} ${i}`.toLowerCase())) return `${base} ${i}`;
  return `${base} ${Date.now() % 1000}`;
}

export function optionLine(o: Pick<Opcion, 'numero' | 'titulo' | 'precio' | 'telefono'>): string {
  return `${o.numero}. ${o.titulo}${o.precio ? ` · ${o.precio}` : ''}${o.telefono ? ' 📞' : ''}`;
}

export interface ProjectRequest {
  texto: string;
  buscar: boolean;
  /** Si se crea desde la página de una cuenta */
  cuentaId?: string | null;
  /** Si el texto vino de la nota anterior, la tarea que esa nota creó se suelta (ahora vive en el proyecto) */
  notaMessageId?: string | null;
}

export async function createProjectFromMessage(ctx: UserCtx, req: ProjectRequest): Promise<{ projectId: string; reply: string }> {
  const [{ data: projs }, { data: plantillas }] = await Promise.all([
    db().from('projects').select('nombre').eq('user_id', ctx.userId),
    db().from('plantillas_contacto').select('nombre').eq('user_id', ctx.userId),
  ]);
  const existentes = (projs ?? []).map((p) => p.nombre as string);
  const cuentas = await activeCuentas(ctx);

  const ai = await projectFromMessage({
    mensaje: req.texto,
    fecha_hoy: ctx.today,
    zona_horaria: ctx.settings.timezone,
    plantillas: (plantillas ?? []).map((p) => p.nombre as string),
    proyectos: existentes,
    cuentas: cuentas.map((c) => c.nombre),
    areas: AREAS_INFO,
  });
  const cuenta = (req.cuentaId ? cuentas.find((c) => c.id === req.cuentaId) : null)
    ?? (ai.cuenta ? cuentas.find((c) => c.nombre.toLowerCase() === ai.cuenta!.toLowerCase()) : null) ?? null;

  const nombre = uniqueName(ai.nombre, existentes);
  const { data: project, error } = await db().from('projects').insert({
    user_id: ctx.userId,
    nombre,
    color: COLORES[existentes.length % COLORES.length],
    orden: existentes.length,
    resumen: ai.resumen || null,
    ficha: ai.ficha.slice(0, 8),
    plantilla_nombre: ai.plantilla,
    consulta_busqueda: ai.consulta_busqueda || null,
    ubicacion: ai.ubicacion,
    origen_texto: req.texto.slice(0, 4000),
    area: cuenta ? 'trabajo' : ai.area ?? 'personal',
    cuenta_id: cuenta?.id ?? null,
    // Un proyecto con algo urgente arranca con importancia alta
    importancia: ai.siguiente_paso.urgencia === 'alta' ? 'alta' : 'media',
  }).select('id').single();
  if (error) throw error;
  const projectId = project.id as string;

  // UN siguiente paso visible; si es urgente y cabe, sube a Hoy
  const { data: paso, error: e2 } = await db().from('tasks').insert({
    user_id: ctx.userId,
    project_id: projectId,
    tipo: 'accion_propia',
    estado: 'backlog',
    titulo: ai.siguiente_paso.titulo.slice(0, 200),
    primer_paso: ai.siguiente_paso.primer_paso.slice(0, 200),
    urgencia: ai.siguiente_paso.urgencia,
    cuadrante: ai.siguiente_paso.urgencia === 'alta' ? 'ui' : 'in',
    origen: 'proyecto',
  }).select('id').single();
  if (e2) throw e2;
  const slot = ai.siguiente_paso.urgencia === 'alta' ? await promoteToToday(paso.id as string) : null;

  if (req.notaMessageId) {
    await db().from('tasks').update({ estado: 'descartada', hoy_fecha: null, hoy_slot: null })
      .eq('user_id', ctx.userId).eq('origen_message_id', req.notaMessageId).in('estado', ['backlog', 'hoy', 'esperando']);
  }
  await db().from('user_settings')
    .update({ ultimo_proyecto_id: projectId, ultima_nota_texto: null, ultima_nota_message_id: null, ultima_nota_at: null })
    .eq('user_id', ctx.userId);

  const lines = [`📁 Proyecto: *${nombre}* (${cuenta ? `cuenta ${cuenta.nombre}` : ai.area === 'trabajo' ? 'Trabajo · CREX' : 'Personal'})`];
  const ficha = ai.ficha.filter((f) => f.campo !== 'Qué').slice(0, 4).map((f) => `${f.campo}: ${f.valor}`).join(' · ');
  if (ficha) lines.push(ficha);
  lines.push(`${slot ? `Subió a Hoy (lugar ${slot})` : 'Siguiente paso'}: ${ai.siguiente_paso.titulo} | Paso 1: ${ai.siguiente_paso.primer_paso}`);

  if (req.buscar) {
    if (!ai.buscar && !ai.consulta_busqueda) {
      lines.push('No vi nada que buscar en internet para esto. Si quieres, agrega opciones con fotos o desde la app.');
    } else {
      try {
        const nuevas = await runProjectSearch(ctx, projectId);
        lines.push(searchSummary(nuevas));
      } catch (err) {
        console.error('[proyecto] la búsqueda falló', err);
        lines.push('No pude buscar opciones ahora. Inténtalo en un rato con el botón "Buscar opciones" del proyecto.');
      }
    }
  } else if (ai.buscar) {
    lines.push('Si quieres que busque opciones en internet, responde "búscalo".');
  }
  return { projectId, reply: lines.join('\n') };
}

export function searchSummary(nuevas: Pick<Opcion, 'numero' | 'titulo' | 'precio' | 'telefono'>[]): string {
  if (!nuevas.length) return 'Busqué en internet y no encontré opciones que encajen. Puedes mandarme fotos de letreros y las sumo al proyecto.';
  const top = nuevas.slice(0, MAX_OPCIONES_RESPUESTA).map(optionLine);
  const conTel = nuevas.filter((o) => o.telefono).map((o) => o.numero);
  const cola = conTel.length
    ? `Responde "contacta ${conTel.slice(0, 2).join(' ')}" y te preparo los mensajes. No se envían sin tu ok.`
    : 'Ninguna trae teléfono a la vista: ábrelas desde el proyecto en la app.';
  return [`Encontré ${nuevas.length} opciones:`, ...top, cola].join('\n');
}

/** Busca en internet y agrega las opciones nuevas (sin repetir enlaces). */
export async function runProjectSearch(ctx: UserCtx, projectId: string): Promise<Opcion[]> {
  const { data: p, error } = await db().from('projects').select('*').eq('id', projectId).eq('user_id', ctx.userId).single();
  if (error) throw error;
  const consulta = (p.consulta_busqueda as string | null) || (p.resumen as string | null) || (p.nombre as string);

  const r = await searchOptions({
    resumen: (p.resumen as string | null) ?? p.nombre,
    ficha: (p.ficha as { campo: string; valor: string }[]) ?? [],
    consulta,
    ubicacion: p.ubicacion ?? null,
    zona_horaria: ctx.settings.timezone,
  });

  const { data: actuales } = await db().from('project_opciones').select('numero, url').eq('project_id', projectId);
  const urls = new Set((actuales ?? []).map((o) => o.url).filter(Boolean));
  let numero = Math.max(0, ...(actuales ?? []).map((o) => o.numero as number));
  const filas = r.opciones
    .filter((o) => /^https?:\/\//.test(o.url) && !urls.has(o.url) && urls.add(o.url))
    .slice(0, 8)
    .map((o) => ({
      user_id: ctx.userId,
      project_id: projectId,
      numero: ++numero,
      titulo: o.titulo.slice(0, 200),
      resumen: o.resumen || null,
      precio: o.precio,
      url: o.url,
      telefono: o.telefono?.replace(/\D/g, '') || null,
      contacto_nombre: o.contacto_nombre,
      fuente: 'busqueda',
    }));
  await db().from('projects').update({ ultima_busqueda_at: new Date().toISOString() }).eq('id', projectId);
  // "contacta 1 3" en WhatsApp se refiere al último proyecto buscado
  await db().from('user_settings').update({ ultimo_proyecto_id: projectId }).eq('user_id', ctx.userId);
  if (!filas.length) return [];
  const { data, error: e2 } = await db().from('project_opciones').insert(filas).select('*');
  if (e2) throw e2;
  return (data as Opcion[]).sort((a, b) => a.numero - b.numero);
}

/** "contacta 1 3": prepara el primer mensaje para esas opciones (borradores en el Buzón). */
export async function contactOptions(
  ctx: UserCtx, projectId: string, numeros: number[], source: 'whatsapp' | 'dashboard',
): Promise<string> {
  const { data: p } = await db().from('projects').select('nombre, plantilla_nombre, resumen').eq('id', projectId).eq('user_id', ctx.userId).single();
  if (!p) return 'No encontré ese proyecto.';
  const { data } = await db().from('project_opciones').select('*').eq('project_id', projectId).in('numero', numeros);
  const opciones = ((data ?? []) as Opcion[]).sort((a, b) => a.numero - b.numero);

  const lines: string[] = [];
  for (const n of numeros) {
    const o = opciones.find((x) => x.numero === n);
    if (!o) { lines.push(`${n}: no existe en *${p.nombre}*.`); continue; }
    if (o.incoming_message_id) { lines.push(`${n}: ya tiene mensaje preparado o enviado.`); continue; }
    if (!o.telefono) { lines.push(`${n}: no trae teléfono.${o.url ? ` Ábrela aquí: ${o.url}` : ''}`); continue; }
    const r = await handleContactRequest(ctx, {
      instruccion: [
        `Contacta al ${o.telefono}${o.contacto_nombre ? ` (${o.contacto_nombre})` : ''} por: ${o.titulo}.`,
        o.resumen, o.precio ? `Precio publicado: ${o.precio}.` : null,
        p.plantilla_nombre ? `Usa la plantilla "${p.plantilla_nombre}".` : null,
        `Es para el proyecto "${p.nombre}"${p.resumen ? `: ${p.resumen}` : ''}.`,
      ].filter(Boolean).join(' '),
      source,
      messageId: `opcion-${o.id}`,
      opcion: { id: o.id, projectId },
    });
    lines.push(r.handled ? r.reply : `${n}: no pude preparar el mensaje.`);
  }
  return [`📁 *${p.nombre}*`, ...lines].join('\n\n');
}
