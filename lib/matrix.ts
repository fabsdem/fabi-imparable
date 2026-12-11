/**
 * Matriz urgente/importante y etiquetas de proyecto (#crex).
 * Funciones puras: las usa el bot (servidor) y la página (navegador). Se prueban en tests/matrix.test.ts.
 */
import type { Cuadrante, Urgencia } from '@/lib/types';

export const CUADRANTES: { id: Cuadrante; titulo: string; ayuda: string }[] = [
  { id: 'ui', titulo: 'Urgente e importante', ayuda: 'Hazlo hoy' },
  { id: 'in', titulo: 'Importante, poco urgente', ayuda: 'Agéndalo' },
  { id: 'un', titulo: 'Urgente, poco importante', ayuda: 'Rápido o delega' },
  { id: 'nn', titulo: 'Ni urgente ni importante', ayuda: 'Algún día' },
];

export const CUADRANTE_CORTO: Record<Cuadrante, string> = {
  ui: 'Urgente + importante', in: 'Importante', un: 'Urgente', nn: 'Algún día',
};

/** Días entre dos fechas YYYY-MM-DD (b - a). */
function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 864e5);
}

/**
 * Cuadrante a partir de la clasificación de una nota:
 * urgente = urgencia alta o vence en 2 días o menos; importante = lo que diga la IA
 * (si no lo dice, todo lo que no sea urgencia baja).
 */
export function cuadranteFrom(
  c: { urgencia: Urgencia; fecha_limite: string | null; importante?: boolean | null },
  today: string,
): Cuadrante {
  const urgente = c.urgencia === 'alta' || (!!c.fecha_limite && daysBetween(today, c.fecha_limite) <= 2);
  const importante = c.importante ?? c.urgencia !== 'baja';
  if (urgente) return importante ? 'ui' : 'un';
  return importante ? 'in' : 'nn';
}

/** Para tareas viejas sin cuadrante (antes de la migración 0008). */
export function cuadranteDe(t: { cuadrante?: Cuadrante | null; urgencia: Urgencia }): Cuadrante {
  if (t.cuadrante) return t.cuadrante;
  return t.urgencia === 'alta' ? 'ui' : t.urgencia === 'media' ? 'in' : 'nn';
}

/** Urgencia equivalente al cuadrante (para que el resto de la app, que usa urgencia, siga funcionando). */
export function urgenciaDe(c: Cuadrante, actual: Urgencia): Urgencia {
  if (c === 'ui' || c === 'un') return 'alta';
  return actual === 'alta' ? 'media' : actual;
}

/** "CREX · Local Kabah" → "crexlocalkabah" (sin tildes, espacios ni signos). */
export function normalizeTag(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

const TAG_RE = /(^|\s)#([\p{L}\p{N}_-]{2,40})/gu;

/** Saca las etiquetas "#algo" del texto. Devuelve las etiquetas y el texto limpio. */
export function extractTags(text: string): { tags: string[]; clean: string } {
  const tags: string[] = [];
  const clean = text.replace(TAG_RE, (_m, pre: string, tag: string) => { tags.push(tag); return pre; })
    .replace(/[ \t]{2,}/g, ' ').trim();
  return { tags, clean };
}

/**
 * Busca el proyecto que corresponde a una etiqueta: igual, empieza igual o contiene la etiqueta.
 * "#crex" encuentra "CREX", "#casa" encuentra "Casa nueva", "#kabah" encuentra "Local Kabah".
 * Si hay empate, gana el nombre más corto.
 */
export function matchProject<T extends { nombre: string }>(tag: string, projects: T[]): T | null {
  const t = normalizeTag(tag);
  if (t.length < 2) return null;
  const scored = projects
    .map((p) => {
      const n = normalizeTag(p.nombre);
      const score = n === t ? 3 : n.startsWith(t) ? 2 : n.includes(t) ? 1 : 0;
      return { p, score, len: n.length };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || a.len - b.len);
  return scored[0]?.p ?? null;
}

/** Etiqueta corta para mostrar: "Local Kabah" → "#localkabah" */
export function tagOf(nombre: string): string {
  return `#${normalizeTag(nombre).slice(0, 20)}`;
}

/** Un Brain Drop es una lista: 3 o más líneas con texto. */
export function looksLikeBrainDrop(text: string): boolean {
  return text.split(/\n+/).map((l) => l.trim()).filter((l) => l.length >= 2).length >= 3;
}

export const DIAS_PROYECTO_QUIETO = 7;
