/**
 * Acepta lo que la usuaria pegue de Railway ("waha-copia.up.railway.app",
 * con o sin https://, con o sin /dashboard) y devuelve solo el origen.
 * Solo se aceptan dominios públicos de Railway: así la clave del puente
 * nunca se manda a otra dirección.
 */
export function normalizarUrlRailway(input: string): string | null {
  let t = input.trim();
  if (!t) return null;
  if (!/^https?:\/\//i.test(t)) t = `https://${t}`;
  let u: URL;
  try { u = new URL(t); } catch { return null; }
  const host = u.hostname.toLowerCase();
  if (!/^[a-z0-9-]+\.up\.railway\.app$/.test(host)) return null;
  return `https://${host}`;
}
