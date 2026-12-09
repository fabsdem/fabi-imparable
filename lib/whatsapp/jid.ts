/** Utilidades para comparar identificadores de WhatsApp entre proveedores. */

const PHONE_DOMAINS = new Set(['s.whatsapp.net', 'c.us']);

export function splitJid(jid: string): { user: string; domain: string } {
  const [rawUser, domain = ''] = jid.toLowerCase().split('@');
  // quita el sufijo de dispositivo: 5215512345678:12@s.whatsapp.net
  const user = rawUser.split(':')[0];
  return { user, domain };
}

/** true si dos JIDs apuntan a la misma cuenta (tolera @c.us vs @s.whatsapp.net). */
export function sameJid(a?: string | null, b?: string | null): boolean {
  if (!a || !b) return false;
  const x = splitJid(a);
  const y = splitJid(b);
  if (x.user !== y.user) return false;
  if (x.domain === y.domain) return true;
  return PHONE_DOMAINS.has(x.domain) && PHONE_DOMAINS.has(y.domain);
}

export function isGroupJid(jid: string): boolean {
  return jid.endsWith('@g.us');
}

export function isStatusOrBroadcastJid(jid: string): boolean {
  return jid === 'status@broadcast' || jid.endsWith('@broadcast') || jid.endsWith('@newsletter');
}
