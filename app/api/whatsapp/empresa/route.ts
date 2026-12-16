/**
 * POST /api/whatsapp/empresa  { url }
 * Guarda la dirección del segundo puente (WAHA de la empresa) y deja lista
 * su sesión "default" con historial, webhook y la marca de "empresa".
 * Después Ajustes pide el QR con /api/whatsapp/qr?linea=empresa.
 */
import { NextResponse } from 'next/server';
import { supabaseAdmin, userIdFromRequest } from '@/lib/supabase/admin';
import { loadCtxByUser } from '@/lib/bot/db';
import { lineClient } from '@/lib/bot/send';
import { normalizarUrlRailway } from '@/lib/whatsapp/railway';
import { env } from '@/lib/env';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  const userId = await userIdFromRequest(req);
  if (!userId) return NextResponse.json({ ok: false, error: 'Sesión no válida' }, { status: 401 });

  const body = (await req.json().catch(() => ({}))) as { url?: string };
  const url = normalizarUrlRailway(body.url ?? '');
  if (!url) {
    return NextResponse.json({ ok: false, error: 'Pega la dirección que te da Railway, algo como waha-empresa.up.railway.app' }, { status: 422 });
  }

  const ctx = await loadCtxByUser(userId);
  if (url === env.wahaUrl) {
    return NextResponse.json({ ok: false, error: 'Esa es la dirección de tu WhatsApp personal. Pega la del puente nuevo (la copia).' }, { status: 422 });
  }

  const instancia = ctx.settings.wa_empresa_instance || 'default';
  const cambio = ctx.settings.wa_empresa_url !== url;
  const patch: Record<string, unknown> = { wa_empresa_url: url, wa_empresa_instance: instancia };
  if (cambio) Object.assign(patch, { wa_empresa_estado: 'desconectado', wa_empresa_own_jid: null, wa_empresa_own_lid: null });
  const { error } = await supabaseAdmin().from('user_settings').update(patch).eq('user_id', userId);
  if (error) {
    console.error('[whatsapp/empresa] guardar', error);
    const falta = /wa_empresa_url/.test(error.message);
    return NextResponse.json({ ok: false, error: falta ? 'Falta correr la migración 0010 en Supabase.' : 'No pude guardar la dirección.' }, { status: 500 });
  }

  const settings = { ...ctx.settings, ...patch } as typeof ctx.settings;
  try {
    const origin = new URL(req.url).origin;
    await lineClient(settings, 'empresa').ensureSession?.({
      webhookUrl: `${origin}/api/webhook/whatsapp?linea=empresa`,
      webhookSecret: env.webhookSecret,
      metadata: { 'fabi.linea': 'empresa' },
    });
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error('[whatsapp/empresa] sesión', err);
    const status = (err as { status?: number }).status;
    const error = status === 401 || status === 403
      ? 'El puente rechazó la clave. En Railway, la copia debe tener la misma WAHA_API_KEY que el original.'
      : 'Guardé la dirección, pero no pude hablar con el puente. Revisa en Railway que la copia esté encendida (en verde) y vuelve a intentar.';
    return NextResponse.json({ ok: false, error }, { status: 502 });
  }
}
