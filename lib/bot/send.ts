import { whatsappClient } from '@/lib/whatsapp';
import type { UserCtx } from '@/lib/types';
import { claimMessage } from './db';
import { botText } from './format';

function client(ctx: UserCtx) {
  if (!ctx.settings.wa_instance_name) throw new Error('La usuaria no tiene instancia de WhatsApp configurada');
  return whatsappClient(ctx.settings.wa_provider, ctx.settings.wa_instance_name);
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
  const { messageId } = await client(ctx).sendText(chatId, botText(text));
  await claimMessage(ctx, messageId, ctx.settings.wa_provider, 'saliente_bot', 'enviado');
  return messageId;
}

/**
 * Envía un mensaje A NOMBRE DE FABI a un tercero (respuesta aprobada o recordatorio).
 * Sin 🤖, pero también se registra para que su eco no se procese.
 */
export async function sendAsUser(ctx: UserCtx, chatId: string, text: string): Promise<string> {
  const { messageId } = await client(ctx).sendText(chatId, text.trim());
  await claimMessage(ctx, messageId, ctx.settings.wa_provider, 'saliente_bot', 'enviado');
  return messageId;
}

export async function downloadAudio(ctx: UserCtx, ev: Parameters<ReturnType<typeof whatsappClient>['downloadAudio']>[0]) {
  return client(ctx).downloadAudio(ev);
}

export async function downloadImage(ctx: UserCtx, ev: Parameters<ReturnType<typeof whatsappClient>['downloadImage']>[0]) {
  return client(ctx).downloadImage(ev);
}

export async function checkNumber(ctx: UserCtx, phoneDigits: string) {
  return client(ctx).checkNumber(phoneDigits);
}
