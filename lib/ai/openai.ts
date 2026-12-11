import OpenAI, { toFile } from 'openai';
import { z } from 'zod';
import { env } from '@/lib/env';
import prompts from './prompts.json';

let client: OpenAI | null = null;
function openai(): OpenAI {
  if (!client) client = new OpenAI({ apiKey: env.openaiApiKey, maxRetries: 2, timeout: 25_000 });
  return client;
}

// ---------- Esquemas (espejo de prompts.json, validados también en código) ----------

export const ClasificacionSchema = z.object({
  tipo: z.enum(['accion_propia', 'seguimiento', 'backlog']),
  titulo: z.string().min(1).max(200),
  proyecto: z.string().nullable(),
  urgencia: z.enum(['baja', 'media', 'alta']),
  fecha_limite: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
  primer_paso: z.string().min(1).max(200),
  para_hoy: z.boolean(),
  es_micro: z.boolean(),
  contacto: z.string().nullable(),
  recordatorio_borrador: z.string().nullable(),
  nota_extra: z.string().nullable(),
  /** Migración 0008: para la matriz urgente/importante (si falta, se deduce de la urgencia) */
  importante: z.boolean().optional(),
});
export type Clasificacion = z.infer<typeof ClasificacionSchema>;

export const BorradorSchema = z.object({
  requiere_respuesta: z.boolean(),
  motivo: z.string(),
  idioma: z.string().min(2).max(8),
  borrador: z.string().nullable(),
  prioridad_buzon: z.enum(['normal', 'alta']),
  sugerir_tarea: z
    .object({
      tipo: z.enum(['accion_propia', 'seguimiento']),
      titulo: z.string(),
      primer_paso: z.string(),
    })
    .nullable(),
});
export type Borrador = z.infer<typeof BorradorSchema>;

export const BriefingSchema = z.object({
  mensaje: z.string().min(1),
  recordatorios: z.array(z.object({ task_id: z.string(), texto: z.string() })),
});
export type Briefing = z.infer<typeof BriefingSchema>;

export const SalienteSchema = z.object({
  promesa: z
    .object({
      titulo: z.string().min(1).max(200),
      primer_paso: z.string().min(1).max(200),
      fecha_limite: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
      urgencia: z.enum(['baja', 'media', 'alta']),
    })
    .nullable(),
  espera: z.object({ titulo: z.string().min(1).max(200), recordatorio_borrador: z.string().min(1) }).nullable(),
});
export type Saliente = z.infer<typeof SalienteSchema>;

export const HistorialSchema = z.object({
  pendientes: z.array(z.object({
    tipo: z.enum(['responder', 'promesa', 'espera']),
    titulo: z.string().min(1).max(200),
    primer_paso: z.string().min(1).max(200),
    mensaje_sugerido: z.string(),
    fecha_origen: z.string(),
  })).max(5),
});
export type Historial = z.infer<typeof HistorialSchema>;

export const ContactoSchema = z.object({
  es_contacto: z.boolean(),
  telefono: z.string().nullable(),
  otros_telefonos: z.array(z.string()),
  contacto_nombre: z.string().nullable(),
  contexto: z.string(),
  plantilla: z.string().nullable(),
  preguntas: z.array(z.string()),
  mensaje: z.string(),
  titulo_tarea: z.string(),
  proyecto: z.string().nullable(),
});
export type Contacto = z.infer<typeof ContactoSchema>;

export const ProyectoSchema = z.object({
  nombre: z.string().min(1).max(80),
  resumen: z.string(),
  ficha: z.array(z.object({ campo: z.string(), valor: z.string() })),
  plantilla: z.string().nullable(),
  buscar: z.boolean(),
  consulta_busqueda: z.string(),
  ubicacion: z.object({ ciudad: z.string().nullable(), region: z.string().nullable(), pais: z.string().nullable() }).nullable(),
  siguiente_paso: z.object({ titulo: z.string().min(1), primer_paso: z.string().min(1), urgencia: z.enum(['baja', 'media', 'alta']) }),
  area: z.enum(['trabajo', 'personal']).optional(),
  cuenta: z.string().nullable().optional(),
});
export type Proyecto = z.infer<typeof ProyectoSchema>;

export const BusquedaSchema = z.object({
  opciones: z.array(z.object({
    titulo: z.string().min(1),
    resumen: z.string(),
    precio: z.string().nullable(),
    url: z.string(),
    telefono: z.string().nullable(),
    contacto_nombre: z.string().nullable(),
  })),
});
export type Busqueda = z.infer<typeof BusquedaSchema>;

export const CuadranteSchema = z.enum(['ui', 'in', 'un', 'nn']);
export const BrainDropSchema = z.object({
  items: z.array(z.object({
    titulo: z.string().min(1).max(200),
    primer_paso: z.string().min(1).max(200),
    cuadrante: CuadranteSchema,
    proyecto: z.string().nullable(),
    fecha_limite: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
    es_micro: z.boolean(),
  })),
});
export type BrainDrop = z.infer<typeof BrainDropSchema>;

// ---------- Llamada genérica con Structured Outputs ----------

type PromptKey = 'clasificacion_notas' | 'borradores_multilingues' | 'resumen_matutino' | 'seguimiento_saliente'
  | 'revision_historial' | 'contacto_nuevo' | 'proyecto_desde_mensaje' | 'brain_drop';

/** Foto para los prompts con visión (gpt-4o-mini acepta imágenes). */
export interface ImageInput { data: Buffer; mimeType: string }

async function structured<T>(key: PromptKey, input: unknown, schema: z.ZodType<T>, image?: ImageInput): Promise<T> {
  const p = prompts[key];
  const completion = await openai().chat.completions.create({
    model: env.openaiModel,
    temperature: p.temperature,
    // El JSON de prompts.json ya trae { type: 'json_schema', json_schema: { strict: true, ... } }
    response_format: p.response_format as OpenAI.ResponseFormatJSONSchema,
    messages: [
      { role: 'system', content: p.system },
      image
        ? {
          role: 'user',
          content: [
            { type: 'text', text: JSON.stringify(input) },
            // detail "high": los dígitos de un letrero lejano se leen mejor (cuesta ~1 centavo)
            { type: 'image_url', image_url: { url: `data:${image.mimeType};base64,${image.data.toString('base64')}`, detail: 'high' } },
          ],
        }
        : { role: 'user', content: JSON.stringify(input) },
    ],
  });
  const choice = completion.choices[0];
  if (choice?.message?.refusal) throw new Error(`La IA se negó (${key}): ${choice.message.refusal}`);
  const content = choice?.message?.content;
  if (!content) throw new Error(`Respuesta vacía de la IA (${key})`);
  return schema.parse(JSON.parse(content));
}

// ---------- API pública ----------

export interface ClasificacionInput {
  fecha_hoy: string;
  dia_semana: string;
  zona_horaria: string;
  proyectos: string[];
  hoy_ocupados: number;
  nota: string;
}
export const classifyNote = (input: ClasificacionInput) =>
  structured('clasificacion_notas', input, ClasificacionSchema);

export interface BorradorInput {
  remitente: string | null;
  mensaje: string;
  historial: { de: 'ella' | 'remitente'; texto: string }[];
  tono: string;
  firma: string | null;
  fecha_hoy: string;
  zona_horaria: string;
}
export const draftReply = (input: BorradorInput) =>
  structured('borradores_multilingues', input, BorradorSchema);

export interface BriefingInput {
  nombre: string;
  fecha_hoy: string;
  dia_semana: string;
  top3: { slot: number; titulo: string; primer_paso: string | null; urgencia: string }[];
  seguimientos: {
    task_id: string; contacto: string | null; titulo: string;
    dias_esperando: number; recordatorio_borrador: string | null;
  }[];
  buzon_pendientes: number;
  modo_baja_energia: boolean;
  micro_tarea: { titulo: string; primer_paso: string | null } | null;
}
export const morningBriefing = (input: BriefingInput) =>
  structured('resumen_matutino', input, BriefingSchema);

export interface SalienteInput {
  fecha_hoy: string;
  dia_semana: string;
  zona_horaria: string;
  contacto: string;
  mensaje_de_ella: string;
  ultimo_mensaje_del_contacto: string | null;
}
export const analyzeOutgoing = (input: SalienteInput) =>
  structured('seguimiento_saliente', input, SalienteSchema);

export interface HistorialInput {
  fecha_hoy: string;
  contacto: string;
  mensajes: { de: 'ella' | 'contacto'; fecha: string; texto: string }[];
}
export const reviewChatHistory = (input: HistorialInput) =>
  structured('revision_historial', input, HistorialSchema);

export interface ContactoInput {
  instruccion: string;
  hay_foto: boolean;
  plantillas: { nombre: string; preguntas: string[] }[];
  tono: string;
  firma: string | null;
  nombre_usuaria: string | null;
  proyectos: string[];
}
export const prepareContact = (input: ContactoInput, image?: ImageInput) =>
  structured('contacto_nuevo', input, ContactoSchema, image);

export interface ProyectoInput {
  mensaje: string;
  fecha_hoy: string;
  zona_horaria: string;
  plantillas: string[];
  proyectos: string[];
  cuentas: string[];
  areas: string;
}
export const projectFromMessage = (input: ProyectoInput) =>
  structured('proyecto_desde_mensaje', input, ProyectoSchema);

export interface BrainDropInput {
  texto: string;
  fecha_hoy: string;
  dia_semana: string;
  zona_horaria: string;
  proyectos: { nombre: string; area: 'trabajo' | 'personal' }[];
  proyecto_elegido: string | null;
}
export const organizeBrainDrop = (input: BrainDropInput) =>
  structured('brain_drop', input, BrainDropSchema);

export interface BusquedaInput {
  resumen: string;
  ficha: { campo: string; valor: string }[];
  consulta: string;
  ubicacion: Proyecto['ubicacion'];
  zona_horaria: string;
}

/**
 * Busca opciones en internet con la herramienta web_search de la Responses API
 * (~1-2 centavos de dólar por búsqueda con gpt-4o-mini). Devuelve solo lo que el esquema permite.
 */
export async function searchOptions(input: BusquedaInput): Promise<Busqueda> {
  const p = prompts.busqueda_opciones;
  const rf = p.response_format.json_schema;
  const loc = input.ubicacion;
  const res = await openai().responses.create({
    model: env.openaiModel,
    temperature: p.temperature,
    instructions: p.system,
    input: JSON.stringify(input),
    tools: [{
      type: 'web_search',
      search_context_size: 'medium',
      user_location: {
        type: 'approximate',
        country: loc?.pais && /^[A-Z]{2}$/i.test(loc.pais) ? loc.pais.toUpperCase() : undefined,
        city: loc?.ciudad ?? undefined,
        region: loc?.region ?? undefined,
        timezone: input.zona_horaria,
      },
    }],
    text: { format: { type: 'json_schema', name: rf.name, schema: rf.schema as Record<string, unknown>, strict: true } },
  }, { timeout: 90_000 });
  const content = res.output_text;
  if (!content) throw new Error('Respuesta vacía de la búsqueda');
  return BusquedaSchema.parse(JSON.parse(content));
}

/** Transcribe un audio con whisper-1. Para notas propias se fija español. */
export async function transcribe(
  data: Buffer,
  mimeType: string,
  opts: { ownNote: boolean },
): Promise<string> {
  const ext = mimeType.includes('mpeg') ? 'mp3' : mimeType.includes('mp4') ? 'm4a' : mimeType.includes('wav') ? 'wav' : 'ogg';
  const file = await toFile(data, `audio.${ext}`, { type: mimeType.split(';')[0] });
  const res = await openai().audio.transcriptions.create({
    model: prompts.whisper.modelo,
    file,
    prompt: prompts.whisper.prompt,
    ...(opts.ownNote ? { language: 'es' } : {}),
  });
  return res.text.trim();
}
