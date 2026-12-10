/**
 * GET /api/whatsapp/status — pregunta al puente el estado real de la sesión y lo guarda.
 * Así Ajustes no depende de haber recibido el evento session.status por webhook.
 */
import { NextResponse } from 'next/server';
import { supabaseAdmin, userIdFromRequest } from '@/lib/supabase/admin';
import { loadCtxByUser } from '@/lib/bot/db';
import { whatsappClient } from '@/lib/whatsapp';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const userId = await userIdFromRequest(req);
  if (!userId) return NextResponse.json({ ok: false, error: 'Sesión no válida' }, { status: 401 });
  const ctx = await loadCtxByUser(userId);
  const { wa_provider, wa_instance_name, wa_estado } = ctx.settings;
  if (!wa_instance_name) {
    return NextResponse.json({ ok: true, estado: wa_estado, motivo: 'Escribe el nombre de la sesión y guarda los cambios.' });
  }

  try {
    const st = await whatsappClient(wa_provider, wa_instance_name).getStatus();
    const patch: Record<string, string> = {};
    if (st.estado !== wa_estado) patch.wa_estado = st.estado;
    if (st.ownerJid) {
      const field = st.ownerJid.endsWith('@lid') ? 'wa_own_lid' : 'wa_own_jid';
      if (!ctx.settings[field]) patch[field] = st.ownerJid;
    }
    if (Object.keys(patch).length) await supabaseAdmin().from('user_settings').update(patch).eq('user_id', userId);

    const motivo = st.noExiste
      ? `El puente no tiene ninguna sesión llamada "${wa_instance_name}". Escribe el nombre exacto (mayúsculas incluidas) y guarda.`
      : null;
    return NextResponse.json({ ok: true, estado: st.estado, motivo });
  } catch (err) {
    console.error('[whatsapp/status]', err);
    const status = (err as { status?: number }).status;
    const motivo = status === 401 || status === 403
      ? 'El puente rechazó la clave. Revisa WAHA_API_KEY en Vercel (debe ser igual a la de Railway).'
      : 'No pude hablar con el puente. Revisa WAHA_API_URL en Vercel y que el servicio esté encendido.';
    return NextResponse.json({ ok: true, estado: wa_estado, motivo });
  }
}
