/** GET /api/whatsapp/qr[?linea=empresa] — QR para conectar WhatsApp desde Ajustes. */
import { NextResponse } from 'next/server';
import { userIdFromRequest } from '@/lib/supabase/admin';
import { loadCtxByUser } from '@/lib/bot/db';
import { empresaConfigurada, lineClient } from '@/lib/bot/send';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const userId = await userIdFromRequest(req);
  if (!userId) return NextResponse.json({ ok: false, error: 'Sesión no válida' }, { status: 401 });
  const empresa = new URL(req.url).searchParams.get('linea') === 'empresa';
  const ctx = await loadCtxByUser(userId);
  const instancia = empresa ? ctx.settings.wa_empresa_instance : ctx.settings.wa_instance_name;
  if (!instancia) {
    return NextResponse.json({ ok: false, error: empresa ? 'Primero pega la dirección del puente de la empresa y dale Conectar.' : 'Primero guarda el nombre de la sesión.' }, { status: 422 });
  }
  if (empresa && !empresaConfigurada(ctx.settings)) {
    return NextResponse.json({ ok: false, error: 'Primero pega la dirección del puente de la empresa y dale Conectar.' }, { status: 422 });
  }
  try {
    const qr = await lineClient(ctx.settings, empresa ? 'empresa' : 'personal').getQr();
    return NextResponse.json({ ok: true, ...qr });
  } catch (err) {
    console.error('[qr]', err);
    if ((err as { status?: number }).status === 425) {
      return NextResponse.json({ ok: false, error: (err as Error).message }, { status: 409 });
    }
    return NextResponse.json({ ok: false, error: 'No pude hablar con el puente de WhatsApp. ¿Está encendido?' }, { status: 502 });
  }
}
