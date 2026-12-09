import type { WaProviderName } from '@/lib/types';
import { evolutionClient, isEvolutionPayload, parseEvolutionWebhook } from './evolution';
import { isWahaPayload, parseWahaWebhook, wahaClient } from './waha';
import type { WaEvent, WhatsAppClient } from './types';

export * from './types';
export * from './jid';

/** Detecta el proveedor por la forma del cuerpo y normaliza el evento. */
export function parseWebhook(body: unknown): WaEvent | null {
  if (isEvolutionPayload(body)) return parseEvolutionWebhook(body);
  if (isWahaPayload(body)) return parseWahaWebhook(body);
  return null;
}

export function whatsappClient(provider: WaProviderName, instance: string): WhatsAppClient {
  return provider === 'waha' ? wahaClient(instance) : evolutionClient(instance);
}
