/**
 * POST|GET /api/cron/morning-briefing
 * Lo llama pg_cron cada 5 min (o Vercel Cron) con Authorization: Bearer CRON_SECRET.
 * usuarios_para_briefing() decide a quién le toca según su zona horaria y hora elegida.
 */
import { NextResponse } from 'next/server';
import { env } from '@/lib/env';
import { hasSecret } from '@/lib/auth';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { loadCtxByUser } from '@/lib/bot/db';
import { sendMorningBriefing } from '@/lib/bot/briefing';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 120;

async function handler(req: Request) {
  if (!hasSecret(req, env.cronSecret)) {
    return NextResponse.json({ ok: false, error: 'no autorizado' }, { status: 401 });
  }

  const { data, error } = await supabaseAdmin().rpc('usuarios_para_briefing');
  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });

  const resultados: { user_id: string; enviado: boolean; error?: string }[] = [];
  for (const row of (data ?? []) as { user_id: string }[]) {
    try {
      const ctx = await loadCtxByUser(row.user_id);
      resultados.push({ user_id: row.user_id, enviado: await sendMorningBriefing(ctx) });
    } catch (err) {
      console.error('[cron] briefing falló', row.user_id, err);
      resultados.push({ user_id: row.user_id, enviado: false, error: (err as Error).message });
    }
  }
  return NextResponse.json({ ok: true, procesados: resultados.length, resultados });
}

export const POST = handler;
export const GET = handler;
