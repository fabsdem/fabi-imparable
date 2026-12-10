/**
 * POST /api/capture  { text, image?, projectId?, brainDrop? }
 * Captura rápida desde el dashboard: misma IA y reglas que una nota de WhatsApp.
 * Con foto (o un texto con teléfono que pide contactar) prepara el primer mensaje en el Buzón.
 * Una lista (3+ líneas, o brainDrop: true) es un Brain Drop: la IA la acomoda en la matriz.
 */
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { userIdFromRequest } from '@/lib/supabase/admin';
import { loadCtxByUser } from '@/lib/bot/db';
import { handleNote } from '@/lib/bot/notes';
import { handleContactRequest, looksLikeContactText } from '@/lib/bot/contact';
import { handleBrainDrop } from '@/lib/bot/brain-drop';
import { looksLikeBrainDrop } from '@/lib/matrix';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const DATA_URL = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/;
const MAX_IMAGE_BYTES = 3_500_000; // Vercel acepta ~4.5 MB por petición; la app reduce la foto antes

const Body = z.object({
  text: z.string().trim().max(6000).default(''),
  image: z.string().regex(DATA_URL).optional(),
  projectId: z.string().uuid().nullish(),
  brainDrop: z.boolean().optional(),
}).refine((b) => b.image || b.text.length >= 2);

export async function POST(req: Request) {
  const userId = await userIdFromRequest(req);
  if (!userId) return NextResponse.json({ ok: false, error: 'Sesión no válida' }, { status: 401 });
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ ok: false, error: 'Escribe algo para guardar' }, { status: 400 });
  const { text, image, projectId, brainDrop } = parsed.data;

  let img: { data: Buffer; mimeType: string } | undefined;
  if (image) {
    const m = image.match(DATA_URL)!;
    img = { mimeType: m[1], data: Buffer.from(m[2], 'base64') };
    if (img.data.length > MAX_IMAGE_BYTES) {
      return NextResponse.json({ ok: false, error: 'La foto es muy pesada. Prueba con una captura de pantalla.' }, { status: 413 });
    }
  }

  try {
    const ctx = await loadCtxByUser(userId);
    const id = `web-${crypto.randomUUID()}`;
    if (img || looksLikeContactText(text)) {
      const r = await handleContactRequest(ctx, { instruccion: text, image: img, source: 'dashboard', messageId: id });
      if (r.handled) return NextResponse.json({ ok: true, confirmacion: r.reply });
      if (!text) {
        return NextResponse.json({ ok: false, error: 'No vi a quién contactar en la foto. Escribe qué hago con ella, ej. "contáctalo para el local".' }, { status: 422 });
      }
    }
    if (brainDrop || looksLikeBrainDrop(text)) {
      const r = await handleBrainDrop(ctx, text, { projectId: projectId ?? null });
      return NextResponse.json({ ok: true, confirmacion: r.reply, guardadas: r.guardadas });
    }
    const confirmacion = await handleNote(ctx, text, id, 'dashboard', projectId ?? null);
    return NextResponse.json({ ok: true, confirmacion });
  } catch (err) {
    console.error('[capture]', err);
    return NextResponse.json({ ok: false, error: 'No pude guardarlo. Intenta de nuevo en un momento.' }, { status: 500 });
  }
}
