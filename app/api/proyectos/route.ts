/**
 * POST /api/proyectos — Proyectos desde un mensaje (dashboard).
 *  { action: 'create',  texto, buscar }        → crea el proyecto (y busca opciones si buscar)
 *  { action: 'search',  projectId }            → busca más opciones en internet
 *  { action: 'contact', projectId, numeros }   → prepara el primer mensaje en el Buzón (no envía)
 * Auth: Authorization: Bearer <access_token de Supabase>
 */
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { userIdFromRequest } from '@/lib/supabase/admin';
import { loadCtxByUser } from '@/lib/bot/db';
import { contactOptions, createProjectFromMessage, runProjectSearch, searchSummary } from '@/lib/bot/project';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 120;

const Body = z.discriminatedUnion('action', [
  z.object({ action: z.literal('create'), texto: z.string().trim().min(5).max(4000), buscar: z.boolean(), cuentaId: z.string().uuid().nullish() }),
  z.object({ action: z.literal('search'), projectId: z.string().uuid() }),
  z.object({ action: z.literal('contact'), projectId: z.string().uuid(), numeros: z.array(z.number().int().min(1).max(99)).min(1).max(5) }),
]);

export async function POST(req: Request) {
  const userId = await userIdFromRequest(req);
  if (!userId) return NextResponse.json({ ok: false, error: 'Sesión no válida' }, { status: 401 });
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ ok: false, error: 'Falta el mensaje' }, { status: 400 });
  const body = parsed.data;

  try {
    const ctx = await loadCtxByUser(userId);
    switch (body.action) {
      case 'create': {
        const r = await createProjectFromMessage(ctx, { texto: body.texto, buscar: body.buscar, cuentaId: body.cuentaId ?? null });
        return NextResponse.json({ ok: true, projectId: r.projectId, mensaje: r.reply });
      }
      case 'search': {
        const nuevas = await runProjectSearch(ctx, body.projectId);
        return NextResponse.json({ ok: true, nuevas: nuevas.length, mensaje: searchSummary(nuevas) });
      }
      case 'contact': {
        const mensaje = await contactOptions(ctx, body.projectId, body.numeros, 'dashboard');
        return NextResponse.json({ ok: true, mensaje });
      }
    }
  } catch (err) {
    console.error('[proyectos]', err);
    return NextResponse.json({ ok: false, error: 'No pude hacerlo ahora. Intenta de nuevo en un momento.' }, { status: 500 });
  }
}
