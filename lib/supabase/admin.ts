import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { env } from '@/lib/env';

let admin: SupabaseClient | null = null;

/**
 * Cliente con SERVICE ROLE: salta RLS. Solo para el backend
 * (webhook, cron, approve después de verificar a la usuaria).
 * Nunca importarlo desde un componente de cliente.
 */
export function supabaseAdmin(): SupabaseClient {
  if (!admin) {
    admin = createClient(env.supabaseUrl, env.supabaseServiceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return admin;
}

/** Valida el access token de Supabase que manda el dashboard y devuelve el user_id. */
export async function userIdFromRequest(req: Request): Promise<string | null> {
  const header = req.headers.get('authorization') ?? '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return null;
  const { data, error } = await supabaseAdmin().auth.getUser(token);
  if (error || !data.user) return null;
  return data.user.id;
}
