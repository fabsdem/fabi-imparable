/**
 * Cuentas (clientes) → proyectos → tareas, y la búsqueda de espacios con brokers.
 * Funciones puras: se usan en el servidor y en la página. Se prueban en tests/cuentas.test.ts.
 */

export type Disponible = 'si' | 'no' | 'sin_confirmar';

const NO_DISPONIBLE = /(ya\s+(se\s+)?(rent|vend|ocup|apart)|ya\s+no\s+(est[aá]|hay|sigue)|no\s+(est[aá]|sigue)\s+disponible|no\s+disponible|ya\s+fue\s+(rentad|vendid)|lo\s+siento|ya\s+no)/i;
const SI_DISPONIBLE = /(s[ií]\s+(est[aá]|sigue)|sigue\s+disponible|est[aá]\s+disponible|a[uú]n\s+(est[aá]|disponible|lo\s+tenemos)|todav[ií]a\s+(est[aá]|disponible)|^\s*s[ií](?![a-záéíóúñ])|disponible\s+inmediat|cuando\s+gustes\s+lo\s+vemos)/i;

/**
 * Lo que PARECE decir la respuesta de un broker sobre la disponibilidad.
 * Es solo una sugerencia: ella la confirma con un toque.
 */
export function guessDisponible(texto: string | null | undefined): 'si' | 'no' | null {
  if (!texto) return null;
  const t = texto.trim();
  if (NO_DISPONIBLE.test(t)) return 'no';
  if (SI_DISPONIBLE.test(t)) return 'si';
  return null;
}

/** A la presentación pasan solo los espacios que le interesan Y que el broker confirmó disponibles. */
export function paraPresentacion<T extends { estado: string; disponible?: Disponible | null }>(opciones: T[]): T[] {
  return opciones.filter((o) => o.estado === 'interesa' && o.disponible === 'si');
}

export interface ResumenBusqueda {
  total: number;
  porContactar: number;
  esperando: number;
  respondieron: number;
  disponibles: number;
  enPresentacion: number;
  /** Días que lleva esperando el broker más atrasado */
  maxDiasEsperando: number;
}

type OpcionMin = {
  estado: string; disponible?: Disponible | null; respondio_at: string | null;
  esperando_desde?: string | null;
};

/** Resumen de la búsqueda de espacios de un proyecto, para la tarjeta de la cuenta. */
export function resumenBusqueda(opciones: OpcionMin[], now = Date.now()): ResumenBusqueda {
  const vivas = opciones.filter((o) => o.estado !== 'descartado');
  const esperando = vivas.filter((o) => o.estado === 'esperando' && !o.respondio_at);
  const dias = esperando.map((o) => (o.esperando_desde ? Math.floor((now - new Date(o.esperando_desde).getTime()) / 864e5) : 0));
  return {
    total: vivas.length,
    porContactar: vivas.filter((o) => o.estado === 'por_contactar').length,
    esperando: esperando.length,
    respondieron: vivas.filter((o) => !!o.respondio_at).length,
    disponibles: vivas.filter((o) => o.disponible === 'si').length,
    enPresentacion: paraPresentacion(vivas).length,
    maxDiasEsperando: dias.length ? Math.max(...dias) : 0,
  };
}

/** Una línea corta para la tarjeta: "3 esperando · 1 respondió · 2 disponibles · 1 para presentar" */
export function lineaResumen(r: ResumenBusqueda): string {
  if (!r.total) return '';
  const partes: string[] = [];
  if (r.porContactar) partes.push(`${r.porContactar} por contactar`);
  if (r.esperando) partes.push(`${r.esperando} esperando${r.maxDiasEsperando >= 2 ? ` (hasta ${r.maxDiasEsperando} d)` : ''}`);
  if (r.respondieron) partes.push(`${r.respondieron} ${r.respondieron === 1 ? 'respondió' : 'respondieron'}`);
  if (r.disponibles) partes.push(`${r.disponibles} ${r.disponibles === 1 ? 'disponible' : 'disponibles'}`);
  if (r.enPresentacion) partes.push(`${r.enPresentacion} para presentar`);
  return partes.join(' · ');
}

/** Texto listo para pegar en la presentación al cliente. */
export function textoPresentacion(
  cuenta: string | null, proyecto: string,
  opciones: { titulo: string; resumen: string | null; precio: string | null; url: string | null; contacto_nombre: string | null }[],
): string {
  const head = `${cuenta ? `${cuenta} · ` : ''}${proyecto}\nEspacios disponibles (${opciones.length}):`;
  const items = opciones.map((o, i) => [
    `${i + 1}. ${o.titulo}${o.precio ? ` · ${o.precio}` : ''}`,
    o.resumen ? `   ${o.resumen}` : null,
    o.contacto_nombre ? `   Broker: ${o.contacto_nombre}` : null,
    o.url ? `   ${o.url}` : null,
  ].filter(Boolean).join('\n'));
  return [head, ...items].join('\n');
}
