import { cookies } from 'next/headers';
import { createServerClient } from '@supabase/ssr';

/** Cliente de servidor con cookies de sesión (Server Components y Route Handlers). */
export async function supabaseServer() {
  const store = await cookies();
  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll: () => store.getAll(),
        setAll: (list) => {
          try {
            list.forEach(({ name, value, options }) => store.set(name, value, options));
          } catch {
            // En Server Components no se pueden escribir cookies; el proxy las refresca.
          }
        },
      },
    },
  );
}
