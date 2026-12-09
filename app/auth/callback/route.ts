import { NextResponse } from 'next/server';
import { supabaseServer } from '@/lib/supabase/server';

/** Destino del enlace mágico: intercambia el código por una sesión y entra al dashboard. */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const code = url.searchParams.get('code');
  if (code) {
    const supabase = await supabaseServer();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(new URL('/', url.origin));
  }
  return NextResponse.redirect(new URL('/login?error=enlace', url.origin));
}
