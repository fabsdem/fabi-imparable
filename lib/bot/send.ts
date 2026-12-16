import { whatsappClient } from '@/lib/whatsapp';
import { wahaClient } from '@/lib/whatsapp/waha';
import { env } from '@/lib/env';
import type { Linea, UserCtx, UserSettings } from '@/lib/types';
import { claimMessage } from './db';
import { botText } from './format';

/** Dirección del puente de la empresa: la guardada en Ajustes o, si no, WAHA_EMPRESA_API_URL de Vercel. */
export function empresaUrl(s: Pick<UserSettings, 'wa_empresa_url'>): string | null {
  return s.wa_empresa_url || env.wahaEmpresaUrl;
}

/** ¿Está configurado el WhatsApp de la empresa? (sesión + dirección del segundo puente) */
export function empresaConfigurada(s: Pick<UserSettings, 'wa_empresa_instance' | 'wa_empresa_url'>): boolean {
  return !!s.wa_empresa_instance && !!empresaUrl(s);
}

/** Cliente del WhatsApp indicado: el personal (el de siempre) o el de la empresa. */
export function lineClient(s: UserSettings, linea: Linea = 'personal') {
  if (linea === 'empresa') {
    if (!empresaConfigurada(s)) throw new Error('El WhatsApp de la empresa no está configurado');
    return wahaClient(s.wa_empresa_instance!, { url: empresaUrl(s)!, key: env.wahaEmpresaKey });
  }
  if (!s.wa_instance_name) throw new Error('La usuaria no tiene instancia de WhatsApp configurada');
  return whatsappClient(s.wa_provider, s.wa_instance_name);
}

/** Para contactar brokers y números nuevos: la empresa si está conectada; si no, el personal. */
export function lineaParaContactos(s: UserSettings): Linea {
  return empresaConfigurada(s) && s.wa_empresa_estado === 'conectado' ? 'empresa' : 'personal';
}

/** Cliente del WhatsApp por el que llegó el evento actual (para bajar audios y fotos). */
function client(ctx: UserCtx) {
  return lineClient(ctx.settings, ctx.linea ?? 'personal');
}

/** Chat propio ("Mis Notas"): preferimos el JID de teléfono; si no, el @lid. */
export function ownChatId(ctx: UserCtx): string {
  const id = ctx.settings.wa_own_jid ?? ctx.settings.wa_own_lid;
  if (!id) throw new Error('No se conoce el chat propio todavía (wa_own_jid vacío)');
  return id;
}

/**
 * Envía un mensaje del BOT: siempre con 🤖 y registrando su id
 * como saliente_bot (capa 3 contra bucles).
 */
export async function sendBot(ctx: UserCtx, text: string, chatId = ownChatId(ctx)): Promise<string> {
  // El bot siempre te escribe en tu chat propio del WhatsApp personal
  const { messageId } = await lineClient(ctx.settings, 'personal').sendText(chatId, botText(text));
  await claimMessage(ctx, messageId, ctx.settings.wa_provider, 'saliente_bot', 'enviado');
  return messageId;
}

/**
 * Envía un mensaje A NOMBRE DE FABI a un tercero (respuesta aprobada o recordatorio).
 * Sin 🤖, pero también se registra para que su eco no se procese.
 */
export async function sendAsUser(ctx: UserCtx, chatId: string, text: string, linea: Linea = 'personal'): Promise<string> {
  const { messageId } = await lineClient(ctx.settings, linea).sendText(chatId, text.trim());
  await claimMessage(ctx, messageId, ctx.settings.wa_provider, 'saliente_bot', 'enviado');
  return messageId;
}

export async function downloadAudio(ctx: UserCtx, ev: Parameters<ReturnType<typeof whatsappClient>['downloadAudio']>[0]) {
  return client(ctx).downloadAudio(ev);
}

export async function downloadImage(ctx: UserCtx, ev: Parameters<ReturnType<typeof whatsappClient>['downloadImage']>[0]) {
  return client(ctx).downloadImage(ev);
}

export async function checkNumber(ctx: UserCtx, phoneDigits: string, linea: Linea = 'personal') {
  return lineClient(ctx.settings, linea).checkNumber(phoneDigits);
}
