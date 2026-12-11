/** Comandos rápidos del chat propio. Se revisan ANTES de llamar a la IA. */

export type Command =
  | { type: 'done'; slot: 1 | 2 | 3 }
  | { type: 'postpone'; slot: 1 | 2 | 3 }
  | { type: 'low_energy' }
  | { type: 'list' }
  // Propuesta 1: Buzón desde WhatsApp
  | { type: 'inbox_ok'; code: string }
  | { type: 'inbox_no'; code: string }
  | { type: 'inbox_edit'; code: string; text: string }
  // Proyectos: "búscalo" / "haz proyecto" (sobre la nota anterior o con texto) y "contacta 1 3"
  | { type: 'project'; search: boolean; text: string | null }
  | { type: 'contact_options'; nums: number[] }
  // "mover a #crex": cambia de proyecto la última tarea guardada
  | { type: 'move'; tag: string };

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

  // "búscalo" / "haz proyecto", solos o seguidos del mensaje (se conserva tal cual)
  const proj = text.trim().match(/^(b[uú]scal[oa]s?|b[uú]scame\s+opciones|haz(?:me)?\s+(?:un\s+)?proyecto|crea(?:r)?\s+(?:un\s+)?proyecto)\s*[:\-.,]?\s*([\s\S]*)$/i);
  if (proj) {
    const rest = proj[2].trim();
    return { type: 'project', search: /^b/i.test(proj[1]), text: rest.length >= 3 ? rest : null };
  }

  // La "#" es obligatoria para no confundir notas como "pasar a recoger a mamá"
  const mover = text.trim().match(/^(?:mover(?:l[ao])?|mu[eé]ve(?:l[ao])?|pasar|p[aá]sal[ao]|cambiar(?:l[ao])?)\s+(?:a|al|para)\s+#([^\n#]{2,40})\s*$/i);
  if (mover) return { type: 'move', tag: mover[1].trim().replace(/[.!]+$/, '') };

  const t = normalize(text);
  let m: RegExpMatchArray | null;
  if ((m = t.match(/^([1-3])$/))) return { type: 'done', slot: Number(m[1]) as 1 | 2 | 3 };
  if ((m = t.match(/^posponer ?([1-3])$/))) return { type: 'postpone', slot: Number(m[1]) as 1 | 2 | 3 };
  if (t === 'cambiar') return { type: 'low_energy' };
  if (t === 'lista') return { type: 'list' };
  if ((m = t.match(/^(?:ok|si|enviar) ([a-z])$/))) return { type: 'inbox_ok', code: m[1].toUpperCase() };
  if ((m = t.match(/^(?:no|descartar) ([a-z])$/))) return { type: 'inbox_no', code: m[1].toUpperCase() };
  if ((m = t.match(/^(?:contacta|contactar|contactalos|contactale|escribele a)\s+((?:\d{1,2}(?:\s*(?:,|y)\s*|\s+)?)+)$/))) {
    const nums = [...new Set(m[1].match(/\d{1,2}/g)!.map(Number))].filter((n) => n > 0).slice(0, 5);
    if (nums.length) return { type: 'contact_options', nums };
  }
  return null;
}
