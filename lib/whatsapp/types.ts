import type { WaProviderName } from '@/lib/types';

/** Mensaje normalizado: el resto del sistema solo conoce esta forma. */
export interface WaMessageEvent {
  type: 'message';
  provider: WaProviderName;
  /** Instancia (Evolution) o sesión (WAHA): se mapea a user_settings.wa_instance_name */
  instance: string;
  messageId: string;
  /** Chat al que pertenece el mensaje (si fromMe, es el destinatario) */
  chatId: string;
  /** JID alternativo del mismo chat (ej. número real cuando chatId es @lid) */
  chatAltId?: string;
  fromMe: boolean;
  isGroup: boolean;
  isStatusOrBroadcast: boolean;
  senderName?: string;
  kind: 'text' | 'audio' | 'other';
  text?: string;
  audio?: { mimeType: string; base64?: string; url?: string };
  /** Foto adjunta (el texto, si lo hay, es su pie de foto) */
  image?: { mimeType: string; base64?: string; url?: string };
  /** JID de la cuenta conectada, si el proveedor lo informa */
  ownerJid?: string;
  /** 'empresa' si la sesión trae metadata fabi.linea=empresa */
  lineaMeta?: 'empresa';
  timestamp: Date;
}

export interface WaConnectionEvent {
  type: 'connection';
  provider: WaProviderName;
  instance: string;
  estado: 'conectado' | 'desconectado' | 'esperando_qr';
  ownerJid?: string;
  /** 'empresa' si la sesión trae metadata fabi.linea=empresa */
  lineaMeta?: 'empresa';
}

export type WaEvent = WaMessageEvent | WaConnectionEvent;

/** Chat reciente para la revisión del historial */
export interface WaChatSummary {
  chatId: string;
  name?: string;
  lastTimestamp: Date | null;
}

/** Mensaje del historial (solo lo necesario para la IA) */
export interface WaHistoryMessage {
  id: string;
  fromMe: boolean;
  text: string;          // "[nota de voz]" o "[archivo]" si no hay texto
  timestamp: Date;
}

export interface WhatsAppClient {
  sendText(chatId: string, text: string): Promise<{ messageId: string }>;
  /** Descarga el audio de un mensaje y devuelve los bytes */
  downloadAudio(ev: WaMessageEvent): Promise<{ data: Buffer; mimeType: string }>;
  /** Revisión del historial: chats con actividad, del más reciente al más antiguo */
  listRecentChats(limit: number): Promise<WaChatSummary[]>;
  /** Últimos mensajes de un chat desde una fecha, del más antiguo al más reciente */
  getChatMessages(chatId: string, since: Date, limit: number): Promise<WaHistoryMessage[]>;
  /** Para la pantalla de Ajustes (Etapa 3) */
  getQr(): Promise<{ qrBase64: string } | { connected: true }>;
  /** Descarga la foto de un mensaje */
  downloadImage(ev: WaMessageEvent): Promise<{ data: Buffer; mimeType: string }>;
  /** ¿Ese número tiene WhatsApp? Devuelve el chatId que usa el puente */
  checkNumber(phoneDigits: string): Promise<{ exists: boolean; chatId: string | null }>;
  /** Pregunta al puente el estado real de la sesión (no depende del webhook) */
  getStatus(): Promise<WaStatus>;
  /** Crea la sesión (con store, webhook y metadata) si no existe, o la arranca si está detenida. Solo WAHA. */
  ensureSession?(opts: { webhookUrl: string; webhookSecret: string; metadata: Record<string, string> }): Promise<void>;
}

export interface WaStatus {
  estado: 'desconectado' | 'esperando_qr' | 'conectado';
  /** La sesión o instancia no existe en el puente (nombre distinto en Ajustes) */
  noExiste?: boolean;
  ownerJid?: string;
}

export class WhatsAppError extends Error {
  constructor(message: string, public status?: number, public body?: unknown) {
    super(message);
  }
}
