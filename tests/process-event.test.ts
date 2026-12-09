/**
 * Enrutamiento del webhook con la base de datos, WhatsApp y OpenAI simulados.
 * Verifica las 3 capas contra bucles y que cada flujo llegue a su destino.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { UserCtx } from '@/lib/types';
import type { WaMessageEvent } from '@/lib/whatsapp';

const claimed = new Set<string>();
const sent: string[] = [];
const calls: string[] = [];

const ctx = (): UserCtx => ({
  userId: 'u1', today: '2026-12-09',
  settings: {
    user_id: 'u1', display_name: 'Fabi', timezone: 'America/Bogota', morning_briefing_time: '07:30',
    briefing_activo: true, ultimo_briefing_fecha: null, tono_respuestas: 'cálido', firma: null, idioma_base: 'es',
    modo_baja_energia: false, modo_baja_energia_fecha: null, focus_minutos_default: 25,
    wa_provider: 'evolution', wa_instance_name: 'fabi', wa_own_jid: '5215512345678@s.whatsapp.net', wa_own_lid: null, wa_estado: 'conectado',
    aprobar_por_whatsapp: true, detectar_promesas: true,
  },
});

vi.mock('@/lib/supabase/admin', () => ({
  supabaseAdmin: () => ({ from: () => ({ update: () => ({ eq: async () => ({}) }) }) }),
}));
vi.mock('@/lib/bot/db', () => ({
  loadCtxByInstance: async () => ctx(),
  claimMessage: async (_c: UserCtx, id: string) => (claimed.has(id) ? false : (claimed.add(id), true)),
  setProcessedResult: async () => {},
}));
vi.mock('@/lib/bot/send', () => ({
  sendBot: async (_c: UserCtx, t: string) => { sent.push(t); const id = `BOT${sent.length}`; claimed.add(id); return id; },
  downloadAudio: async () => ({ data: Buffer.from('x'), mimeType: 'audio/ogg' }),
}));
vi.mock('@/lib/ai/openai', () => ({ transcribe: async () => 'nota desde audio' }));
vi.mock('@/lib/bot/outgoing', () => ({ analyzeOutgoingSafe: async (_c: UserCtx, i: { texto: string }) => { calls.push(`saliente:${i.texto}`); } }));
vi.mock('@/lib/bot/notes', () => ({ handleNote: async (_c: UserCtx, t: string) => { calls.push(`nota:${t}`); return `Guardado en Backlog: ${t}`; } }));
vi.mock('@/lib/bot/run-command', () => ({ runCommand: async (_c: UserCtx, cmd: { type: string }) => { calls.push(`cmd:${cmd.type}`); return 'ok'; } }));
vi.mock('@/lib/bot/inbox', () => ({
  handleIncoming: async (_c: UserCtx, _e: WaMessageEvent, t: string) => { calls.push(`buzon:${t}`); return 'pendiente'; },
  markFollowupReplied: async () => { calls.push('seguimiento'); return 0; },
  markChatAnsweredManually: async () => { calls.push('respondio_a_mano'); },
}));

const { processEvent } = await import('@/lib/bot/process-event');

const OWN = '5215512345678@s.whatsapp.net';
let n = 0;
const ev = (over: Partial<WaMessageEvent>): WaMessageEvent => ({
  type: 'message', provider: 'evolution', instance: 'fabi', messageId: `M${++n}`, chatId: OWN,
  fromMe: true, isGroup: false, isStatusOrBroadcast: false, kind: 'text', text: 'comprar pan',
  timestamp: new Date(), ...over,
});

beforeEach(() => { claimed.clear(); sent.length = 0; calls.length = 0; });

describe('processEvent', () => {
  it('nota propia → clasificación y confirmación 🤖', async () => {
    expect(await processEvent(ev({}))).toBe('nota');
    expect(calls).toEqual(['nota:comprar pan']);
    expect(sent).toHaveLength(1);
  });

  it('capa 1: ignora mensajes que empiezan con 🤖', async () => {
    expect(await processEvent(ev({ text: '🤖 Guardado en Hoy: X' }))).toBe('ignorado_bucle');
    expect(calls).toEqual([]);
    expect(sent).toEqual([]);
  });

  it('capa 2: el mismo message_id no se procesa dos veces', async () => {
    const e = ev({});
    await processEvent(e);
    expect(await processEvent(e)).toBe('duplicado');
    expect(calls).toHaveLength(1);
  });

  it('capa 3: el eco de un mensaje enviado por el bot se descarta aunque pierda el 🤖', async () => {
    await processEvent(ev({}));                       // el bot responde con id BOT1
    expect(await processEvent(ev({ messageId: 'BOT1', text: 'Guardado en Backlog: comprar pan' }))).toBe('duplicado');
    expect(sent).toHaveLength(1);
  });

  it('los comandos no llaman a la IA', async () => {
    expect(await processEvent(ev({ text: '2' }))).toBe('comando');
    expect(calls).toEqual(['cmd:done']);
  });

  it('nota de voz propia → transcribe y clasifica', async () => {
    expect(await processEvent(ev({ kind: 'audio', text: undefined, audio: { mimeType: 'audio/ogg' } }))).toBe('nota');
    expect(calls).toEqual(['nota:nota desde audio']);
  });

  it('chat propio con @lid se reconoce si el proveedor informa al dueño', async () => {
    expect(await processEvent(ev({ chatId: '777@lid', ownerJid: '777@lid' }))).toBe('nota');
  });

  it('mensaje de tercero → Buzón y revisión de seguimientos', async () => {
    expect(await processEvent(ev({ fromMe: false, chatId: '999@s.whatsapp.net', text: '¿Nos vemos mañana?' }))).toBe('buzon');
    expect(calls).toEqual(['seguimiento', 'buzon:¿Nos vemos mañana?']);
    expect(sent).toEqual([]);
  });

  it('grupos y estados se ignoran', async () => {
    expect(await processEvent(ev({ fromMe: false, chatId: '1@g.us', isGroup: true }))).toBe('ignorado_filtro');
    expect(await processEvent(ev({ fromMe: false, chatId: 'status@broadcast', isStatusOrBroadcast: true }))).toBe('ignorado_filtro');
    expect(calls).toEqual([]);
  });

  it('si Fabi responde a mano a un tercero, sus borradores pendientes se archivan', async () => {
    expect(await processEvent(ev({ chatId: '999@s.whatsapp.net', text: 'sí, mañana' }))).toBe('respuesta_propia');
    expect(calls).toEqual(['respondio_a_mano', 'saliente:sí, mañana']);
  });

  it('"ok A" en el chat propio es comando, no nota', async () => {
    expect(await processEvent(ev({ text: 'ok A' }))).toBe('comando');
    expect(calls).toEqual(['cmd:inbox_ok']);
  });

  it('nunca responde en el chat de un tercero', async () => {
    await processEvent(ev({ fromMe: false, chatId: '999@s.whatsapp.net', text: 'hola' }));
    await processEvent(ev({ chatId: '999@s.whatsapp.net', text: 'hola' }));
    expect(sent).toEqual([]);
  });
});
