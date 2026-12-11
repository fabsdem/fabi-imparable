/**
 * Variables de entorno. Se leen de forma perezosa para que el build de Next
 * no falle si falta alguna; el error aparece solo cuando se usa.
 */
function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Falta la variable de entorno ${name}`);
  return value;
}

export const env = {
  get supabaseUrl() { return required('NEXT_PUBLIC_SUPABASE_URL'); },
  get supabaseServiceRoleKey() { return required('SUPABASE_SERVICE_ROLE_KEY'); },
  get openaiApiKey() { return required('OPENAI_API_KEY'); },
  get openaiModel() { return process.env.OPENAI_MODEL || 'gpt-4o-mini'; },
  /** Secreto compartido que el puente de WhatsApp manda en cada webhook. */
  get webhookSecret() { return required('WHATSAPP_WEBHOOK_SECRET'); },
  /** Secreto que pg_cron (o Vercel Cron) manda como Bearer. */
  get cronSecret() { return required('CRON_SECRET'); },
  // Evolution API
  get evolutionUrl() { return required('EVOLUTION_API_URL').replace(/\/$/, ''); },
  get evolutionKey() { return required('EVOLUTION_API_KEY'); },
  // WAHA
  get wahaUrl() { return required('WAHA_API_URL').replace(/\/$/, ''); },
  get wahaKey() { return required('WAHA_API_KEY'); },
  // WAHA del WhatsApp de la empresa (opcional: un segundo servicio en Railway)
  get wahaEmpresaUrl() { return (process.env.WAHA_EMPRESA_API_URL ?? '').replace(/\/$/, '') || null; },
  get wahaEmpresaKey() { return process.env.WAHA_EMPRESA_API_KEY || process.env.WAHA_API_KEY || ''; },
};
