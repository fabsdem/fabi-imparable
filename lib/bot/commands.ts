/** Comandos rápidos del chat propio. Se revisan ANTES de llamar a la IA. */

export type Command =
  | { type: 'done'; slot: 1 | 2 | 3 }
  | { type: 'postpone'; slot: 1 | 2 | 3 }
  | { type: 'low_energy' }
  | { type: 'list' }
  // Propuesta 1: Buzón desde WhatsApp
  | { type: 'inbox_ok'; code: string }
  | { type: 'inbox_no'; code: string }
  | { type: 'inbox_edit'; code: string; text: string };

function normalize(text: string): string {
  return text
    .normalize('NFD').replace(/[̀-ͯ]/g, '') // quita tildes
    .toLowerCase()
    .replace(/[.!¡?¿,;:]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function parseCommand(text: string | undefined): Command | null {
  if (!text) return null;

  // "editar A <texto>": el texto se conserva tal cual (mayúsculas, tildes, saltos de línea)
  const edit = text.trim().match(/^editar\s+([a-zA-Z])\s*[:\-]?\s+([\s\S]+)$/i);
  if (edit) return { type: 'inbox_edit', code: edit[1].toUpperCase(), text: edit[2].trim() };

  const t = normalize(text);
  let m: RegExpMatchArray | null;
  if ((m = t.match(/^([1-3])$/))) return { type: 'done', slot: Number(m[1]) as 1 | 2 | 3 };
  if ((m = t.match(/^posponer ?([1-3])$/))) return { type: 'postpone', slot: Number(m[1]) as 1 | 2 | 3 };
  if (t === 'cambiar') return { type: 'low_energy' };
  if (t === 'lista') return { type: 'list' };
  if ((m = t.match(/^(?:ok|si|enviar) ([a-z])$/))) return { type: 'inbox_ok', code: m[1].toUpperCase() };
  if ((m = t.match(/^(?:no|descartar) ([a-z])$/))) return { type: 'inbox_no', code: m[1].toUpperCase() };
  return null;
}
