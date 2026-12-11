/**
 * POST /api/webhook/whatsapp
 * Recibe eventos de Evolution API o WAHA (se detecta por la forma del cuerpo).
 * Responde siempre 200 a eventos válidos para que el proveedor no reintente en bucle;
 * los errores quedan en processed_messages.resultado = 'error'.
 */
import { NextResponse } from 'next/server';
import { env } from '@/lib/env';
import { hasSecret } from '@/lib/auth';
import { parseWebhook } from '@/lib/whatsapp';
import { processEvent } from '@/lib/bot/process-event';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 120; // "búscalo" busca en internet (hasta ~1 min)

export async function POST(req: Request) {
  if (!hasSecret(req, env.webhookSecret)) {
    return NextResponse.json({ ok: false, error: 'no autorizado' }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: 'JSON inválido' }, { status: 400 });
  }

  const ev = parseWebhook(body);
  if (!ev) return NextResponse.json({ ok: true, resultado: 'evento_no_relevante' });

  try {
    // El WhatsApp de la empresa manda sus eventos a ...?linea=empresa
    const linea = new URL(req.url).searchParams.get('linea') === 'empresa' ? 'empresa' : 'personal';
    const resultado = await processEvent(ev, linea);
    return NextResponse.json({ ok: true, resultado });
  } catch (err) {
    // Fallo de infraestructura (p. ej. Supabase caído) antes de reclamar el mensaje:
    // 500 permite que el proveedor reintente sin riesgo de duplicar.
    console.error('[webhook] fallo general', err);
    return NextResponse.json({ ok: false, error: 'error interno' }, { status: 500 });
  }
}
