/**
 * GET /api/whatsapp/status[?linea=empresa] — pregunta al puente el estado real de la sesión y lo guarda.
 * Así Ajustes no depende de haber recibido el evento session.status por webhook.
 */
import { NextResponse } from 'next/server';
import { supabaseAdmin, userIdFromRequest } from '@/lib/supabase/admin';
import { loadCtxByUser } from '@/lib/bot/db';
import { empresaConfigurada, lineClient } from '@/lib/bot/send';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const userId = await userIdFromRequest(req);
  if (!userId) return NextResponse.json({ ok: false, error: 'Sesión no válida' }, { status: 401 });
  const empresa = new URL(req.url).searchParams.get('linea') === 'empresa';
  const ctx = await loadCtxByUser(userId);
  const s = ctx.settings;
  const instancia = empresa ? s.wa_empresa_instance : s.wa_instance_name;
  const estadoActual = (empresa ? s.wa_empresa_estado : s.wa_estado) ?? 'desconectado';
  const campoEstado = empresa ? 'wa_empresa_estado' : 'wa_estado';

  if (!instancia) {
    return NextResponse.json({ ok: true, estado: estadoActual, motivo: empresa ? 'Pega la dirección del puente de la empresa y dale Conectar.' : 'Escribe el nombre de la sesión y guarda los cambios.' });
  }
  if (empresa && !empresaConfigurada(s)) {
    return NextResponse.json({ ok: true, estado: estadoActual, motivo: 'Pega la dirección del puente de la empresa y dale Conectar.' });
  }

  try {
    const st = await lineClient(s, empresa ? 'empresa' : 'personal').getStatus();
    const patch: Record<string, string> = {};
    if (st.estado !== estadoActual) patch[campoEstado] = st.estado;
    if (st.ownerJid) {
      const lid = st.ownerJid.endsWith('@lid');
      const field = empresa ? (lid ? 'wa_empresa_own_lid' : 'wa_empresa_own_jid') : (lid ? 'wa_own_lid' : 'wa_own_jid');
      if (!s[field]) patch[field] = st.ownerJid;
    }
    if (Object.keys(patch).length) await supabaseAdmin().from('user_settings').update(patch).eq('user_id', userId);

    const motivo = st.noExiste
      ? `El puente no tiene ninguna sesión llamada "${instancia}". Escribe el nombre exacto (mayúsculas incluidas) y guarda.`
      : null;
    return NextResponse.json({ ok: true, estado: st.estado, motivo });
  } catch (err) {
    console.error('[whatsapp/status]', err);
    const status = (err as { status?: number }).status;
    const motivo = empresa
      ? (status === 401 || status === 403
        ? 'El puente de la empresa rechazó la clave: en Railway debe tener la misma WAHA_API_KEY que el original.'
        : 'No pude hablar con el puente de la empresa. Revisa en Railway que esté encendido.')
      : (status === 401 || status === 403
        ? 'El puente rechazó la clave. Revisa WAHA_API_KEY en Vercel (debe ser igual a la de Railway).'
        : 'No pude hablar con el puente. Revisa WAHA_API_URL en Vercel y que el servicio esté encendido.');
    return NextResponse.json({ ok: true, estado: estadoActual, motivo });
  }
}
