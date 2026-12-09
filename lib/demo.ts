/** Modo demo (NEXT_PUBLIC_DEMO=1): datos de ejemplo en memoria, sin Supabase ni WhatsApp. */
export const isDemo = () => process.env.NEXT_PUBLIC_DEMO === '1';
