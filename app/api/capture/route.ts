/**
 * POST /api/capture  { text }
 * Captura rápida desde el dashboard: misma IA y reglas que una nota de WhatsApp.
 */
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { userIdFromRequest } from '@/lib/supabase/admin';
import { loadCtxByUser } from '@/lib/bot/db';
import { handleNote } from '@/lib/bot/notes';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 30;

const Body = z.object({ text: z.string().trim().min(2).max(2000) });

export async function POST(req: Request) {
  const userId = await userIdFromRequest(req);
  if (!userId) return NextResponse.json({ ok: false, error: 'Sesión no válida' }, { status: 401 });
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ ok: false, error: 'Escribe algo para guardar' }, { status: 400 });

  try {
    const ctx = await loadCtxByUser(userId);
    const confirmacion = await handleNote(ctx, parsed.data.text, `web-${crypto.randomUUID()}`, 'dashboard');
    return NextResponse.json({ ok: true, confirmacion });
  } catch (err) {
    console.error('[capture]', err);
    return NextResponse.json({ ok: false, error: 'No pude guardarlo. Intenta de nuevo en un momento.' }, { status: 500 });
  }
}
