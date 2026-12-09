/**
 * GET  /api/historial  → última revisión (para Ajustes)
 * POST /api/historial  → revisa los últimos 30 días y crea pendientes NO urgentes
 * Auth: Authorization: Bearer <access_token de Supabase>
 */
import { NextResponse } from 'next/server';
import { supabaseAdmin, userIdFromRequest } from '@/lib/supabase/admin';
import { loadCtxByUser } from '@/lib/bot/db';
import { HistoryBusyError, runHistoryScan } from '@/lib/bot/history-run';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

export async function GET(req: Request) {
  const userId = await userIdFromRequest(req);
  if (!userId) return NextResponse.json({ ok: false, error: 'Sesión no válida' }, { status: 401 });
  const { data } = await supabaseAdmin().from('historial_escaneos').select('*')
    .eq('user_id', userId).order('iniciado_at', { ascending: false }).limit(1);
  return NextResponse.json({ ok: true, ultimo: data?.[0] ?? null });
}

export async function POST(req: Request) {
  const userId = await userIdFromRequest(req);
  if (!userId) return NextResponse.json({ ok: false, error: 'Sesión no válida' }, { status: 401 });
  try {
    const ctx = await loadCtxByUser(userId);
    const r = await runHistoryScan(ctx);
    return NextResponse.json({ ok: true, ...r });
  } catch (err) {
    const status = err instanceof HistoryBusyError ? 409 : 500;
    console.error('[historial]', err);
    return NextResponse.json({ ok: false, error: (err as Error).message }, { status });
  }
}
