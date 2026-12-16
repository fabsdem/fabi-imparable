/**
 * Adaptador para WAHA (WhatsApp HTTP API).
 * Webhook: suscribir SOLO el evento "message.any" (incluye los propios) y "session.status".
 * Envío:   POST {WAHA_API_URL}/api/sendText  { session, chatId, text }  (header X-Api-Key)
 * ⚠️ Verificar nombres de campos contra la versión y el engine desplegados (Etapa 4).
 */
import { env } from '@/lib/env';
import { isGroupJid, isStatusOrBroadcastJid } from './jid';
import { WhatsAppError, type WaStatus, type WaChatSummary, type WaEvent, type WaHistoryMessage, type WaMessageEvent, type WhatsAppClient } from './types';

/* eslint-disable @typescript-eslint/no-explicit-any */
type Any = any;

export function isWahaPayload(body: Any): boolean {
  return !!body && typeof body === 'object' && 'session' in body && 'payload' in body && 'event' in body;
}

function serializedId(id: Any): string | undefined {
  if (!id) return undefined;
  if (typeof id === 'string') return id;
  return id._serialized ?? id.id ?? undefined;
}

/** WORKING → conectado, SCAN_QR_CODE → esperando_qr, lo demás → desconectado. */
export function wahaEstado(status: unknown): { estado: WaStatus['estado'] } {
  const s = String(status ?? '');
  return { estado: s === 'WORKING' ? 'conectado' : s === 'SCAN_QR_CODE' ? 'esperando_qr' : 'desconectado' };
}

export function parseWahaWebhook(body: Any): WaEvent | null {
  const event = String(body.event ?? '');
  const instance = String(body.session ?? '');
  const ownerJid: string | undefined = body.me?.id ?? undefined;
  // La sesión de la empresa se crea con metadata {"fabi.linea": "empresa"} y WAHA la repite en cada webhook
  const lineaMeta = body.metadata?.['fabi.linea'] === 'empresa' ? 'empresa' as const : undefined;

  if (event === 'session.status') {
    const { estado } = wahaEstado(body.payload?.status);
    return { type: 'connection', provider: 'waha', instance, estado, ownerJid, lineaMeta };
  }
  if (event !== 'message' && event !== 'message.any') return null;

  const p = body.payload ?? {};
  const messageId = serializedId(p.id);
  if (!messageId) return null;

  const fromMe = !!p.fromMe;
  const chatId: string = String(fromMe ? p.to : p.from);
  const mime: string = p.media?.mimetype ?? '';
  const isAudio = !!p.hasMedia && (mime.startsWith('audio/') || p._data?.type === 'ptt');
  const isImage = !!p.hasMedia && mime.startsWith('image/');
  const text: string | undefined = typeof p.body === 'string' && p.body.trim() ? p.body.trim() : undefined;
  const kind: WaMessageEvent['kind'] = isAudio ? 'audio' : text ? 'text' : 'other';

  const ts = Number(p.timestamp);
  return {
    type: 'message',
    provider: 'waha',
    instance,
    messageId,
    chatId,
    chatAltId: p._data?.key?.remoteJidAlt ?? undefined,
    fromMe,
    isGroup: isGroupJid(chatId) || !!p.participant,
    isStatusOrBroadcast: isStatusOrBroadcastJid(chatId),
    senderName: p._data?.notifyName ?? p._data?.pushName ?? p._data?.Info?.PushName ?? undefined,
    kind,
    text: isAudio ? undefined : text,
    audio: isAudio ? { mimeType: mime || 'audio/ogg', url: p.media?.url ?? undefined } : undefined,
    image: isImage ? { mimeType: mime, url: p.media?.url ?? undefined } : undefined,
    ownerJid,
    lineaMeta,
    timestamp: Number.isFinite(ts) && ts > 0 ? new Date(ts * 1000) : new Date(),
  };
}

function toDate(ts: unknown): Date | null {
  const n = Number(ts);
  if (!Number.isFinite(n) || n <= 0) return null;
  return new Date(n > 1e12 ? n : n * 1000); // acepta segundos o milisegundos
}

/** Normaliza la respuesta de /chats/overview. Exportada para pruebas. */
export function parseWahaChats(body: unknown): WaChatSummary[] {
  const list = Array.isArray(body) ? body : [];
  return list
    .map((c: Any) => ({
      chatId: serializedId(c?.id) ?? '',
      name: c?.name ?? undefined,
      lastTimestamp: toDate(c?.lastMessage?.timestamp ?? c?._chat?.conversationTimestamp ?? c?.timestamp),
    }))
    .filter((c) => c.chatId)
    .sort((a, b) => (b.lastTimestamp?.getTime() ?? 0) - (a.lastTimestamp?.getTime() ?? 0));
}

/** Normaliza la respuesta de /chats/{id}/messages. Exportada para pruebas. */
export function parseWahaMessages(body: unknown): WaHistoryMessage[] {
  const list = Array.isArray(body) ? body : [];
  return list
    .map((m: Any) => {
      const body = typeof m?.body === 'string' ? m.body.trim() : '';
      const mime: string = m?.media?.mimetype ?? '';
      const text = body || (m?.hasMedia ? (mime.startsWith('audio/') ? '[nota de voz]' : '[archivo]') : '');
      return { id: serializedId(m?.id) ?? '', fromMe: !!m?.fromMe, text, timestamp: toDate(m?.timestamp) ?? new Date(0) };
    })
    .filter((m) => m.id && m.text)
    .sort((a, b) => a.timestamp.getTime() - b.timestamp.getTime());
}

/** conn: otro servicio WAHA (ej. el del WhatsApp de la empresa). Si no se da, usa WAHA_API_URL. */
export function wahaClient(session: string, conn?: { url: string; key: string }): WhatsAppClient {
  const base = conn?.url ?? env.wahaUrl;
  const key = conn?.key ?? env.wahaKey;
  const headers = { 'Content-Type': 'application/json', 'X-Api-Key': key };

  async function media(url: string): Promise<Buffer> {
    // Un puente copiado puede traer el WAHA_BASE_URL del original: pedimos el archivo a este puente
    if (conn) { try { const u = new URL(url); url = base + u.pathname + u.search; } catch { /* se usa tal cual */ } }
    const res = await fetch(url, { headers: { 'X-Api-Key': key }, cache: 'no-store' });
    if (!res.ok) throw new WhatsAppError(`WAHA media respondió ${res.status}`, res.status);
    return Buffer.from(await res.arrayBuffer());
  }

  return {
    async sendText(chatId, text) {
      const res = await fetch(`${base}/api/sendText`, {
        method: 'POST', headers, cache: 'no-store',
        body: JSON.stringify({ session, chatId, text }),
      });
      const body: Any = await res.json().catch(() => null);
      if (!res.ok) throw new WhatsAppError(`WAHA sendText respondió ${res.status}`, res.status, body);
      const messageId = serializedId(body?.id) ?? serializedId(body?.key?.id) ?? body?._data?.id?._serialized;
      if (!messageId) throw new WhatsAppError('WAHA no devolvió id del mensaje', 200, body);
      return { messageId };
    },

    async downloadAudio(ev) {
      if (!ev.audio?.url) throw new WhatsAppError('WAHA no descargó el audio (media.url vacío). Revisa la config de medios.');
      return { data: await media(ev.audio.url), mimeType: ev.audio.mimeType };
    },

    async downloadImage(ev) {
      if (!ev.image?.url) throw new WhatsAppError('WAHA no descargó la foto (media.url vacío). Revisa la config de medios.');
      return { data: await media(ev.image.url), mimeType: ev.image.mimeType };
    },

    async checkNumber(phoneDigits) {
      const qs = new URLSearchParams({ phone: phoneDigits, session });
      const res = await fetch(`${base}/api/contacts/check-exists?${qs}`, { headers, cache: 'no-store' });
      const body: Any = await res.json().catch(() => null);
      if (!res.ok) throw new WhatsAppError(`WAHA check-exists respondió ${res.status}`, res.status, body);
      return { exists: !!body?.numberExists, chatId: body?.chatId ?? null };
    },

    async listRecentChats(limit) {
      const res = await fetch(`${base}/api/${encodeURIComponent(session)}/chats/overview?limit=${limit}&offset=0`, { headers, cache: 'no-store' });
      const body: Any = await res.json().catch(() => null);
      if (!res.ok) {
        throw new WhatsAppError(
          `WAHA no devolvió los chats (${res.status}). ¿La sesión tiene el "store" de NOWEB activado?`, res.status, body);
      }
      return parseWahaChats(body);
    },

    async getChatMessages(chatId, since, limit) {
      const qs = new URLSearchParams({
        limit: String(limit),
        downloadMedia: 'false',
        'filter.timestamp.gte': String(Math.floor(since.getTime() / 1000)),
      });
      const res = await fetch(`${base}/api/${encodeURIComponent(session)}/chats/${encodeURIComponent(chatId)}/messages?${qs}`, { headers, cache: 'no-store' });
      const body: Any = await res.json().catch(() => null);
      if (!res.ok) throw new WhatsAppError(`WAHA no devolvió los mensajes de ${chatId} (${res.status})`, res.status, body);
      return parseWahaMessages(body);
    },

    async getQr() {
      const res = await fetch(`${base}/api/${encodeURIComponent(session)}/auth/qr?format=image`, {
        headers: { ...headers, Accept: 'application/json' }, cache: 'no-store',
      });
      if (res.status === 422 || res.status === 400) {
        // 422 también sale mientras la sesión arranca: solo decimos "conectado" si de verdad lo está
        const st = await fetch(`${base}/api/sessions/${encodeURIComponent(session)}`, { headers, cache: 'no-store' });
        const sb: Any = await st.json().catch(() => null);
        if (sb?.status === 'WORKING') return { connected: true };
        throw new WhatsAppError('El WhatsApp se está preparando. Espera unos segundos y vuelve a tocar Mostrar QR.', 425, sb);
      }
      const body: Any = await res.json().catch(() => null);
      if (!res.ok || !body?.data) throw new WhatsAppError(`WAHA QR respondió ${res.status}`, res.status, body);
      return { qrBase64: `data:${body.mimetype ?? 'image/png'};base64,${body.data}` };
    },

    async ensureSession(opts) {
      const url = `${base}/api/sessions/${encodeURIComponent(session)}`;
      const res = await fetch(url, { headers, cache: 'no-store' });
      if (res.status === 404) {
        const crear = await fetch(`${base}/api/sessions`, {
          method: 'POST', headers, cache: 'no-store',
          body: JSON.stringify({
            name: session,
            start: true,
            config: {
              metadata: opts.metadata,
              noweb: { store: { enabled: true, fullSync: false } },
              webhooks: [{
                url: opts.webhookUrl,
                events: ['message.any', 'session.status'],
                customHeaders: [{ name: 'Authorization', value: `Bearer ${opts.webhookSecret}` }],
              }],
            },
          }),
        });
        if (!crear.ok) throw new WhatsAppError(`WAHA crear sesión respondió ${crear.status}`, crear.status, await crear.json().catch(() => null));
        return;
      }
      const body: Any = await res.json().catch(() => null);
      if (!res.ok) throw new WhatsAppError(`WAHA sesión respondió ${res.status}`, res.status, body);
      if (body?.status === 'STOPPED' || body?.status === 'FAILED') {
        const start = await fetch(`${url}/start`, { method: 'POST', headers, cache: 'no-store' });
        if (!start.ok) throw new WhatsAppError(`WAHA iniciar sesión respondió ${start.status}`, start.status);
      }
    },

    async getStatus(): Promise<WaStatus> {
      const res = await fetch(`${base}/api/sessions/${encodeURIComponent(session)}`, { headers, cache: 'no-store' });
      if (res.status === 404) return { estado: 'desconectado', noExiste: true };
      const body: Any = await res.json().catch(() => null);
      if (!res.ok) throw new WhatsAppError(`WAHA sesión respondió ${res.status}`, res.status, body);
      return { ...wahaEstado(body?.status), ownerJid: body?.me?.id ?? undefined };
    },
  };
}
