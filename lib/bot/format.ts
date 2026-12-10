/** Textos del bot. Todo lo que envía el bot pasa por botText(). */

export const BOT_PREFIX = '🤖';

/** Garantiza el prefijo 🤖 (la capa 1 contra bucles depende de esto). */
export function botText(text: string): string {
  const t = text.trim();
  return t.startsWith(BOT_PREFIX) ? t : `${BOT_PREFIX} ${t}`;
}

export function startsWithBot(text?: string | null): boolean {
  return !!text && text.trimStart().startsWith(BOT_PREFIX);
}

const VALIDACIONES = [
  '✓ Hecho. Una menos.',
  '✓ Listo. Eso ya no ocupa espacio en tu cabeza.',
  '✓ Hecho. Bien ahí.',
  '✓ Tachado. Buen avance.',
  '✓ Completo. Ese impulso cuenta.',
];
export function validacionPositiva(seed = Date.now()): string {
  return VALIDACIONES[Math.abs(seed) % VALIDACIONES.length];
}

export interface Top3Item { slot: number; titulo: string; primer_paso: string | null; urgencia?: string }

/** Lista determinista del Top 3 (para "lista" y como respaldo del resumen). */
export function formatTop3(items: Top3Item[]): string {
  if (items.length === 0) {
    return botText('Hoy no hay prioridades. Elige una del backlog cuando quieras, sin prisa.');
  }
  const lines = items
    .sort((a, b) => a.slot - b.slot)
    .map((t) => `${t.slot}. ${t.titulo}${t.primer_paso ? ` → ${t.primer_paso}` : ''}${t.urgencia === 'alta' ? ' ⚡' : ''}`);
  return botText(['*Hoy, solo esto:*', ...lines, '', 'Responde 1, 2 o 3 al terminar · posponer n · cambiar · lista'].join('\n'));
}

export interface BriefingFallbackInput {
  nombre: string;
  top3: Top3Item[];
  seguimientos: { contacto: string | null; titulo: string; dias_esperando: number }[];
  buzon_pendientes: number;
  modo_baja_energia: boolean;
  micro_tarea: { titulo: string; primer_paso: string | null } | null;
}

/** Resumen sin IA: se usa si OpenAI falla o la salida no cumple las reglas. */
export function briefingFallback(i: BriefingFallbackInput): string {
  const out: string[] = [`${BOT_PREFIX} Buenos días, ${i.nombre}. Un paso a la vez basta.`, ''];
  if (i.modo_baja_energia) {
    out.push(i.micro_tarea
      ? `*Modo suave:* solo una cosa → ${i.micro_tarea.primer_paso ?? i.micro_tarea.titulo}`
      : '*Modo suave:* hoy basta con descansar y responder lo urgente.');
  } else if (i.top3.length === 0) {
    out.push('Hoy no hay prioridades. Elige una del backlog cuando quieras, sin prisa.');
  } else {
    out.push('*Hoy, solo esto:*');
    for (const t of [...i.top3].sort((a, b) => a.slot - b.slot)) {
      out.push(`${t.slot}. ${t.titulo}${t.primer_paso ? ` → ${t.primer_paso}` : ''}${t.urgencia === 'alta' ? ' ⚡' : ''}`);
    }
  }
  out.push('');
  if (i.seguimientos.length) {
    out.push('*Esperando respuesta:*');
    for (const s of i.seguimientos) out.push(`• ${s.contacto ?? 'Alguien'}: ${s.titulo} (${s.dias_esperando} d)`);
  }
  if (i.buzon_pendientes > 0) {
    out.push(`📥 ${i.buzon_pendientes} ${i.buzon_pendientes === 1 ? 'mensaje' : 'mensajes'} por aprobar en el buzón.`);
  }
  out.push('', 'Responde 1, 2 o 3 al terminar · posponer n · cambiar · lista');
  return out.join('\n').replace(/\n{3,}/g, '\n\n');
}

/** El resumen de la IA es válido si empieza con 🤖, 🤖 aparece una sola vez y mide ≤ 900. */
export function briefingEsValido(mensaje: string): boolean {
  return mensaje.startsWith(BOT_PREFIX) && mensaje.split(BOT_PREFIX).length === 2 && mensaje.length <= 900;
}

/** Preguntas de una plantilla, como nota de la tarea. */
export function questionsNote(preguntas: string[]): string {
  return preguntas.length ? `Preguntas:\n${preguntas.map((p) => `• ${p}`).join('\n')}` : '';
}
