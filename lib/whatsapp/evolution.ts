/**
 * Adaptador para Evolution API v2.
 * Webhook: evento messages.upsert / connection.update.
 * Envío:   POST {EVOLUTION_API_URL}/message/sendText/{instance}  (header apikey)
 * ⚠️ Verificar nombres de campos contra la versión desplegada (Etapa 4).
 */
import { env } from '@/lib/env';
import { isGroupJid, isStatusOrBroadcastJid } from './jid';
import { WhatsAppError, type WaEvent, type WaMessageEvent, type WhatsAppClient } from './types';

/* eslint-disable @typescript-eslint/no-explicit-any */
type Any = any;

function normEvent(e: unknown): string {
  return String(e ?? '').toLowerCase().replace(/_/g, '.');
}

export function isEvolutionPayload(body: Any): boolean {
  return !!body && typeof body === 'object' && 'instance' in body && 'data' in body && 'event' in body;
}

export function parseEvolutionWebhook(body: Any): WaEvent | null {
  const event = normEvent(body.event);
  const instance = String(body.instance ?? '');
  const ownerJid: string | undefined = typeof body.sender === 'string' ? body.sender : undefined;

  if (event === 'connection.update') {
    const state = String(body.data?.state ?? '');
    const estado = state === 'open' ? 'conectado' : state === 'connecting' ? 'esperando_qr' : 'desconectado';
    return { type: 'connection', provider: 'evolution', instance, estado, ownerJid };
  }
  if (event === 'qrcode.updated') {
    return { type: 'connection', provider: 'evolution', instance, estado: 'esperando_qr' };
  }
  if (event !== 'messages.upsert') return null;

  const data = Array.isArray(body.data) ? body.data[0] : body.data;
  const key = data?.key;
  if (!key?.id || !key?.remoteJid) return null;

  const msg = data.message ?? {};
  // Reacciones, ediciones, borrados y mensajes de sistema no son mensajes nuevos
  if (msg.protocolMessage || msg.reactionMessage || msg.editedMessage || data.messageStubType) return null;

  const chatId: string = key.remoteJid;
  const chatAltId: string | undefined = key.remoteJidAlt ?? key.senderPn ?? undefined;

  const text: string | undefined =
    msg.conversation ??
    msg.extendedTextMessage?.text ??
    msg.imageMessage?.caption ??
    msg.videoMessage?.caption ??
    msg.documentMessage?.caption ??
    undefined;

  const audio = msg.audioMessage;
  const image = msg.imageMessage;
  const kind: WaMessageEvent['kind'] = audio ? 'audio' : text ? 'text' : 'other';

  const ts = Number(data.messageTimestamp);
  return {
    type: 'message',
    provider: 'evolution',
    instance,
    messageId: String(key.id),
    chatId,
    chatAltId,
    fromMe: !!key.fromMe,
    isGroup: isGroupJid(chatId),
    isStatusOrBroadcast: isStatusOrBroadcastJid(chatId),
    senderName: data.pushName || undefined,
    kind,
    text: text?.trim() || undefined,
    audio: audio
      ? { mimeType: audio.mimetype ?? 'audio/ogg', base64: msg.base64 ?? data.base64 ?? undefined }
      : undefined,
    image: image ? { mimeType: image.mimetype ?? 'image/jpeg', base64: msg.base64 ?? data.base64 ?? undefined } : undefined,
    ownerJid,
    timestamp: Number.isFinite(ts) && ts > 0 ? new Date(ts * 1000) : new Date(),
  };
}

export function evolutionClient(instance: string): WhatsAppClient {
  const base = env.evolutionUrl;
  const headers = { 'Content-Type': 'application/json', apikey: env.evolutionKey };

  async function call(path: string, init: RequestInit): Promise<Any> {
    const res = await fetch(`${base}${path}`, { ...init, headers, cache: 'no-store' });
    const body = await res.json().catch(() => null);
    if (!res.ok) throw new WhatsAppError(`Evolution ${path} respondió ${res.status}`, res.status, body);
    return body;
  }

  async function mediaBase64(messageId: string): Promise<{ base64: string; mimetype?: string }> {
    const body = await call(`/chat/getBase64FromMediaMessage/${encodeURIComponent(instance)}`, {
      method: 'POST',
      body: JSON.stringify({ message: { key: { id: messageId } }, convertToMp4: false }),
    });
    if (!body?.base64) throw new WhatsAppError('Evolution no devolvió el archivo en base64', 200, body);
    return body;
  }

  return {
    async sendText(chatId, text) {
      const body = await call(`/message/sendText/${encodeURIComponent(instance)}`, {
        method: 'POST',
        body: JSON.stringify({ number: chatId, text }),
      });
      const messageId = body?.key?.id;
      if (!messageId) throw new WhatsAppError('Evolution no devolvió key.id', 200, body);
      return { messageId: String(messageId) };
    },

    async downloadAudio(ev) {
      if (ev.audio?.base64) {
        return { data: Buffer.from(ev.audio.base64, 'base64'), mimeType: ev.audio.mimeType };
      }
      const body = await mediaBase64(ev.messageId);
      return { data: Buffer.from(body.base64, 'base64'), mimeType: body.mimetype ?? ev.audio?.mimeType ?? 'audio/ogg' };
    },

    async downloadImage(ev) {
      if (ev.image?.base64) {
        return { data: Buffer.from(ev.image.base64, 'base64'), mimeType: ev.image.mimeType };
      }
      const body = await mediaBase64(ev.messageId);
      return { data: Buffer.from(body.base64, 'base64'), mimeType: body.mimetype ?? ev.image?.mimeType ?? 'image/jpeg' };
    },

    async checkNumber(phoneDigits) {
      const body = await call(`/chat/whatsappNumbers/${encodeURIComponent(instance)}`, {
        method: 'POST', body: JSON.stringify({ numbers: [phoneDigits] }),
      });
      const r = Array.isArray(body) ? body[0] : null;
      return { exists: !!r?.exists, chatId: r?.jid ?? null };
    },

    async listRecentChats() {
      throw new WhatsAppError('La revisión del historial por ahora solo funciona con WAHA.');
    },

    async getChatMessages() {
      throw new WhatsAppError('La revisión del historial por ahora solo funciona con WAHA.');
    },

    async getQr() {
      const body = await call(`/instance/connect/${encodeURIComponent(instance)}`, { method: 'GET' });
      if (body?.base64) return { qrBase64: String(body.base64) };
      return { connected: true };
    },

    async getStatus() {
      try {
        const body = await call(`/instance/connectionState/${encodeURIComponent(instance)}`, { method: 'GET' });
        const state = String(body?.instance?.state ?? body?.state ?? '');
        return { estado: state === 'open' ? 'conectado' : state === 'connecting' ? 'esperando_qr' : 'desconectado' } as const;
      } catch (err) {
        if (err instanceof WhatsAppError && err.status === 404) return { estado: 'desconectado', noExiste: true } as const;
        throw err;
      }
    },
  };
}
