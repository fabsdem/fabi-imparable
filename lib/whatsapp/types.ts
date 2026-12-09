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
  /** JID de la cuenta conectada, si el proveedor lo informa */
  ownerJid?: string;
  timestamp: Date;
}

export interface WaConnectionEvent {
  type: 'connection';
  provider: WaProviderName;
  instance: string;
  estado: 'conectado' | 'desconectado' | 'esperando_qr';
  ownerJid?: string;
}

export type WaEvent = WaMessageEvent | WaConnectionEvent;

export interface WhatsAppClient {
  sendText(chatId: string, text: string): Promise<{ messageId: string }>;
  /** Descarga el audio de un mensaje y devuelve los bytes */
  downloadAudio(ev: WaMessageEvent): Promise<{ data: Buffer; mimeType: string }>;
  /** Para la pantalla de Ajustes (Etapa 3) */
  getQr(): Promise<{ qrBase64: string } | { connected: true }>;
}

export class WhatsAppError extends Error {
  constructor(message: string, public status?: number, public body?: unknown) {
    super(message);
  }
}
