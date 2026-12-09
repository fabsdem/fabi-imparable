/** GET /api/whatsapp/qr — QR para conectar WhatsApp desde Ajustes. */
import { NextResponse } from 'next/server';
import { userIdFromRequest } from '@/lib/supabase/admin';
import { loadCtxByUser } from '@/lib/bot/db';
import { whatsappClient } from '@/lib/whatsapp';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const userId = await userIdFromRequest(req);
  if (!userId) return NextResponse.json({ ok: false, error: 'Sesión no válida' }, { status: 401 });
  const ctx = await loadCtxByUser(userId);
  const { wa_provider, wa_instance_name } = ctx.settings;
  if (!wa_instance_name) {
    return NextResponse.json({ ok: false, error: 'Primero guarda el nombre de la instancia.' }, { status: 422 });
  }
  try {
    const qr = await whatsappClient(wa_provider, wa_instance_name).getQr();
    return NextResponse.json({ ok: true, ...qr });
  } catch (err) {
    console.error('[qr]', err);
    return NextResponse.json({ ok: false, error: 'No pude hablar con el puente de WhatsApp. ¿Está encendido?' }, { status: 502 });
  }
}
