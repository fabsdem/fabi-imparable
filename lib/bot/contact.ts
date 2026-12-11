/**
 * "Contáctalo para el local" (+ foto del letrero) → borrador del PRIMER mensaje en el Buzón.
 * Nunca envía nada solo: el mensaje sale cuando Fabi lo aprueba ("ok A" o el botón).
 */
import { supabaseAdmin } from '@/lib/supabase/admin';
import { prepareContact, type Contacto, type ImageInput } from '@/lib/ai/openai';
import type { UserCtx } from '@/lib/types';
import { assignCode } from './inbox';
import { checkNumber, lineaParaContactos } from './send';
import { questionsNote } from './format';

const db = () => supabaseAdmin();

const MX_TZ = /^America\/(Mexico_City|Cancun|Merida|Monterrey|Matamoros|Chihuahua|Ciudad_Juarez|Ojinaga|Mazatlan|Bahia_Banderas|Hermosillo|Tijuana)$/;

/** Código de país de la usuaria: de su propio número (ej. 5219981234567 → 52) o de su zona horaria. */
export function ownCountryCode(ownJid: string | null, timezone: string): string | null {
  const own = (ownJid ?? '').split('@')[0].replace(/\D/g, '');
  if (!(ownJid ?? '').endsWith('@lid') && own.length > 10) {
    const cc = own.slice(0, own.length - 10);
    return cc === '521' ? '52' : cc;
  }
  return MX_TZ.test(timezone) ? '52' : null;
}

/**
 * Deja el número como lo espera WhatsApp: solo dígitos y con código de país.
 * "998 123 4567" en México → "529981234567". Devuelve null si no parece un teléfono.
 */
export function normalizePhone(raw: string, countryCode: string | null): string | null {
  let d = raw.replace(/\D/g, '');
  if (d.startsWith('00')) d = d.slice(2);
  if (countryCode === '52') {
    if (/^04[45]\d{10}$/.test(d)) d = d.slice(3);      // prefijos viejos de celular en México
    if (/^521\d{10}$/.test(d)) d = `52${d.slice(3)}`;
  }
  if (d.length === 10 && countryCode && !d.startsWith(countryCode)) d = `${countryCode}${d}`;
  if (d.length < 10 || d.length > 15) return null;
  return d;
}

/** "529981234567" → "+52 998 123 4567" (solo para mostrar). */
export function prettyPhone(digits: string): string {
  const m = digits.match(/^(\d{1,3})(\d{3})(\d{3})(\d{4})$/);
  return m ? `+${m[1]} ${m[2]} ${m[3]} ${m[4]}` : `+${digits}`;
}


export interface ContactRequest {
  instruccion: string;
  image?: ImageInput;
  /** whatsapp: la tarjeta para aprobar se manda al chat propio; dashboard: queda en el Buzón */
  source: 'whatsapp' | 'dashboard';
  messageId: string;
  /** Viene de "contacta 1 3": la opción del proyecto ya existe */
  opcion?: { id: string; projectId: string };
}

export type ContactResult =
  | { handled: false; contexto: string | null }
  | { handled: true; reply: string };

/** Atajo barato: un texto sin foto solo pasa por aquí si trae un teléfono y pide contactar. */
export function looksLikeContactText(text: string): boolean {
  const hasPhone = /(?:\+?\d[\s\-.()]*){8,}/.test(text);
  const verb = /(cont[aá]ct|escr[ií]b|mensaje|preg[uú]nt|whats|ll[aá]m)/i.test(text);
  return hasPhone && verb;
}

export async function handleContactRequest(ctx: UserCtx, req: ContactRequest): Promise<ContactResult> {
  const [{ data: plantillas }, { data: proyectos }] = await Promise.all([
    db().from('plantillas_contacto').select('nombre, preguntas').eq('user_id', ctx.userId).order('nombre'),
    db().from('projects').select('id, nombre').eq('user_id', ctx.userId).eq('archivado', false).order('orden'),
  ]);

  const ai = await prepareContact({
    instruccion: req.instruccion,
    hay_foto: !!req.image,
    plantillas: (plantillas ?? []).map((p) => ({ nombre: p.nombre as string, preguntas: (p.preguntas as string[]) ?? [] })),
    tono: ctx.settings.tono_respuestas,
    firma: ctx.settings.firma,
    nombre_usuaria: ctx.settings.display_name,
    proyectos: req.opcion ? [] : (proyectos ?? []).map((p) => p.nombre as string),
  }, req.image);

  if (!ai.es_contacto) return { handled: false, contexto: ai.contexto || null };

  const cc = ownCountryCode(ctx.settings.wa_own_jid, ctx.settings.timezone);
  const digits = ai.telefono ? normalizePhone(ai.telefono, cc) : null;
  if (!digits) {
    return {
      handled: true,
      reply: req.image
        ? 'Vi la foto, pero no pude leer bien el número. Escríbemelo así: "contáctalo al 998 123 4567 para el local".'
        : 'No encontré un número completo. Escríbemelo así: "contáctalo al 998 123 4567 para el local".',
    };
  }

  // ¿Tiene WhatsApp? Si el puente no contesta, se intenta con el formato estándar.
  // A números nuevos (brokers) se les escribe desde el WhatsApp de la empresa si está conectado
  const linea = lineaParaContactos(ctx.settings);
  let chatId: string | null = `${digits}@c.us`;
  try {
    const r = await checkNumber(ctx, digits, linea);
    chatId = r.exists ? (r.chatId ?? chatId) : null;
  } catch (err) {
    console.error('[contacto] no se pudo verificar el número', err);
  }

  const nombre = ai.contacto_nombre?.trim() || prettyPhone(digits);
  // ¿Es parte de un proyecto? (de "contacta 1 3" o porque la IA lo reconoció)
  const proyecto = req.opcion
    ? { id: req.opcion.projectId }
    : (proyectos ?? []).find((p) => ai.proyecto && (p.nombre as string).toLowerCase() === ai.proyecto.toLowerCase()) ?? null;
  const opcionId = req.opcion?.id
    ?? (proyecto ? await addPhotoOption(ctx, proyecto.id as string, ai, digits, chatId) : null);

  if (!chatId) return { handled: true, reply: await saveCallTask(ctx, ai, digits, nombre, req, proyecto?.id as string | undefined, opcionId) };

  const { data: row, error } = await db().from('incoming_messages').insert({
    user_id: ctx.userId,
    provider: ctx.settings.wa_provider,
    wa_message_id: `contacto-${req.messageId}`,
    wa_linea: linea,
    chat_jid: chatId,
    sender_jid: chatId,
    sender_nombre: ai.contacto_nombre?.trim() ? `${nombre} · ${prettyPhone(digits)}` : nombre,
    tipo_mensaje: 'texto',
    texto_original: null,
    idioma: 'es',
    requiere_respuesta: true,
    motivo_ia: ai.contexto || null,
    borrador: ai.mensaje,
    estado: 'pendiente',
    prioridad: 'normal',
    tipo_buzon: 'contacto_nuevo',
    plantilla_preguntas: ai.preguntas,
    project_opcion_id: opcionId,
    sugerencia_tarea: {
      tipo: 'seguimiento',
      titulo: ai.titulo_tarea || `Esperar respuesta de ${nombre}`,
      primer_paso: 'Abrir el chat y ver si ya respondió',
    },
  }).select('id').single();
  if (error) throw error;
  if (opcionId) {
    await db().from('project_opciones').update({ incoming_message_id: row.id, chat_jid: chatId, telefono: digits }).eq('id', opcionId);
  }

  const plantilla = ai.plantilla ? ` con tus preguntas de *${ai.plantilla}*` : '';
  const enProyecto = proyecto && !req.opcion && 'nombre' in proyecto ? `\n📁 Lo sumé a *${proyecto.nombre as string}*.` : '';
  if (req.source === 'whatsapp' && ctx.settings.aprobar_por_whatsapp) {
    const code = await assignCode(ctx, row.id as string);
    if (code) {
      return {
        handled: true,
        reply: [
          `📇 *${nombre}*${ai.contexto ? `: ${ai.contexto}` : ''}`,
          `✍️ ${code}: "${ai.mensaje}"`,
          `Responde: ok ${code} · editar ${code} tu texto · no ${code}`,
        ].join('\n') + enProyecto,
      };
    }
  }
  return {
    handled: true,
    reply: `Listo: preparé el mensaje para ${nombre}${plantilla}. Está en tu Buzón y no se envía hasta que lo apruebes.${enProyecto}`,
  };
}

/** El número no tiene WhatsApp: tarea para llamar, con las preguntas anotadas. */
async function saveCallTask(
  ctx: UserCtx, ai: Contacto, digits: string, nombre: string, req: ContactRequest,
  projectId?: string, opcionId?: string | null,
): Promise<string> {
  const tel = prettyPhone(digits);
  const { data: task, error } = await db().from('tasks').insert({
    user_id: ctx.userId,
    project_id: projectId ?? null,
    tipo: 'accion_propia',
    estado: 'backlog',
    titulo: `Llamar a ${nombre}`.slice(0, 200),
    primer_paso: `Marcar al ${tel}`.slice(0, 200),
    notas: [ai.contexto, questionsNote(ai.preguntas)].filter(Boolean).join('\n\n') || null,
    urgencia: 'media',
    es_micro: true,
    contacto_nombre: nombre,
    origen: 'contacto_nuevo',
    origen_message_id: req.source === 'whatsapp' ? req.messageId : null,
  }).select('id').single();
  if (error) throw error;
  if (opcionId) await db().from('project_opciones').update({ task_id: task.id, telefono: digits }).eq('id', opcionId);
  return `El ${tel} no tiene WhatsApp. Te dejé la tarea "Llamar a ${nombre}" con las preguntas anotadas.`;
}

/** Una foto o un número reconocido como parte de un proyecto se suma como opción. */
async function addPhotoOption(ctx: UserCtx, projectId: string, ai: Contacto, digits: string, chatId: string | null): Promise<string | null> {
  for (let intento = 0; intento < 3; intento++) {
    const { data: ult } = await db().from('project_opciones').select('numero')
      .eq('project_id', projectId).order('numero', { ascending: false }).limit(1);
    const { data, error } = await db().from('project_opciones').insert({
      user_id: ctx.userId,
      project_id: projectId,
      numero: ((ult?.[0]?.numero as number | undefined) ?? 0) + 1,
      titulo: (ai.contexto || ai.contacto_nombre || prettyPhone(digits)).slice(0, 200),
      telefono: digits,
      contacto_nombre: ai.contacto_nombre,
      chat_jid: chatId,
      fuente: 'foto',
    }).select('id').single();
    if (!error) return data.id as string;
    if (error.code !== '23505') { console.error('[contacto] no se pudo sumar la opción', error); return null; }
  }
  return null;
}
