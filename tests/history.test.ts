import { describe, expect, it } from 'vitest';
import { chatWorthReviewing, historyKey, scanHistory, toTaskRow, type HistoryDeps, type HistoryTaskRow } from '@/lib/bot/history';
import { parseWahaChats, parseWahaMessages } from '@/lib/whatsapp/waha';
import type { HistorialInput } from '@/lib/ai/openai';
import type { UserCtx } from '@/lib/types';
import type { WaChatSummary, WaHistoryMessage } from '@/lib/whatsapp/types';

const NOW = new Date('2026-12-09T15:00:00Z');
const daysAgo = (d: number) => new Date(NOW.getTime() - d * 864e5);
const ctx = { userId: 'u1', today: '2026-12-09', settings: { timezone: 'America/Bogota', wa_own_jid: '573000000000@c.us', wa_own_lid: '999@lid' } } as unknown as UserCtx;

const msg = (fromMe: boolean, text: string, d = 2): WaHistoryMessage => ({ id: `${Math.random()}`, fromMe, text, timestamp: daysAgo(d) });

function setup(chats: WaChatSummary[], messages: Record<string, WaHistoryMessage[]>, pendientes: Record<string, { tipo: 'responder' | 'promesa' | 'espera' }[]>) {
  const saved: HistoryTaskRow[] = [];
  const keys = new Set<string>();
  const reviewed: HistorialInput[] = [];
  const deps: HistoryDeps = {
    now: () => NOW,
    client: {
      listRecentChats: async () => chats,
      getChatMessages: async (id) => messages[id] ?? [],
    },
    review: async (input) => {
      reviewed.push(input);
      const chat = Object.keys(pendientes).find((k) => input.contacto === k) ?? '';
      return { pendientes: (pendientes[chat] ?? []).map((p) => ({ ...p, titulo: `T ${p.tipo}`, primer_paso: 'Abrir el chat', mensaje_sugerido: 'Hola', fecha_origen: '2026-12-01' })) };
    },
    saveTask: async (row) => {
      if (keys.has(row.historial_clave)) return false;
      keys.add(row.historial_clave);
      saved.push(row);
      return true;
    },
    contactName: async (id, name) => name ?? id,
  };
  return { deps, saved, reviewed };
}

const chat = (chatId: string, d = 1, name?: string): WaChatSummary => ({ chatId, name: name ?? chatId, lastTimestamp: daysAgo(d) });

describe('revisión del historial', () => {
  it('ignora grupos, estados, canales, tu propio chat y chats de más de 30 días', async () => {
    const chats = [chat('1@g.us'), chat('status@broadcast'), chat('x@newsletter'), chat('573000000000@s.whatsapp.net'), chat('999@lid'), chat('viejo@c.us', 45), chat('ana@c.us')];
    const { deps, reviewed } = setup(chats, Object.fromEntries(chats.map((c) => [c.chatId, [msg(false, '¿me mandas el archivo?')]])), {});
    const r = await scanHistory(ctx, deps);
    expect(reviewed.map((x) => x.contacto)).toEqual(['ana@c.us']);
    expect(r.chatsRevisados).toBe(1);
  });

  it('no gasta IA en chats sin texto real', async () => {
    const { deps, reviewed } = setup([chat('ana@c.us')], { 'ana@c.us': [msg(false, '[nota de voz]'), msg(true, 'ok')] }, {});
    await scanHistory(ctx, deps);
    expect(reviewed).toHaveLength(0);
  });

  it('respeta el máximo de chats', async () => {
    const chats = Array.from({ length: 60 }, (_, i) => chat(`c${i}@c.us`));
    const { deps, reviewed } = setup(chats, Object.fromEntries(chats.map((c) => [c.chatId, [msg(false, 'hola, ¿cómo vas con eso?')]])), {});
    await scanHistory(ctx, deps);
    expect(reviewed).toHaveLength(40);
  });

  it('crea pendientes no urgentes y no los repite al correrla otra vez', async () => {
    const chats = [chat('ana@c.us', 1, 'Ana')];
    const { deps, saved } = setup(chats, { 'ana@c.us': [msg(false, '¿me confirmas lo del viernes?')] }, { Ana: [{ tipo: 'responder' }, { tipo: 'espera' }, { tipo: 'promesa' }] });
    const r1 = await scanHistory(ctx, deps);
    const r2 = await scanHistory(ctx, deps);
    expect(r1.pendientesCreados).toBe(2); // máximo 2 por chat
    expect(r2.pendientesCreados).toBe(0);
    expect(saved.every((s) => s.urgencia === 'baja' && s.origen === 'historial')).toBe(true);
    expect(saved.map((s) => s.estado)).toEqual(['backlog', 'esperando']);
  });

  it('un chat con error no detiene a los demás', async () => {
    const { deps } = setup([chat('a@c.us'), chat('b@c.us', 1, 'B')], { 'b@c.us': [msg(false, '¿vienes mañana?')] }, { B: [{ tipo: 'responder' }] });
    const orig = deps.client.getChatMessages;
    deps.client.getChatMessages = async (id, s, l) => { if (id === 'a@c.us') throw new Error('x'); return orig(id, s, l); };
    const r = await scanHistory(ctx, deps);
    expect(r).toMatchObject({ chatsConError: 1, pendientesCreados: 1 });
  });

  it('si fallan todos los chats, avisa del store de WAHA', async () => {
    const { deps } = setup([chat('a@c.us')], {}, {});
    deps.client.getChatMessages = async () => { throw new Error('404'); };
    await expect(scanHistory(ctx, deps)).rejects.toThrow(/store/);
  });
});

describe('mapeo a tareas', () => {
  it('espera → Esperando respuesta con la fecha real y recordatorio', () => {
    const row = toTaskRow(ctx, 'ana@c.us', 'Ana', { tipo: 'espera', titulo: 'Recibir factura', primer_paso: 'Abrir chat', mensaje_sugerido: 'Hola Ana', fecha_origen: '2026-11-20' });
    expect(row).toMatchObject({ tipo: 'seguimiento', estado: 'esperando', esperando_desde: '2026-11-20T12:00:00Z', recordatorio_borrador: 'Hola Ana', urgencia: 'baja', historial_clave: historyKey('ana@c.us', 'espera') });
  });
  it('responder → Backlog con el mensaje sugerido en notas', () => {
    const row = toTaskRow(ctx, 'ana@c.us', 'Ana', { tipo: 'responder', titulo: 'Responder a Ana', primer_paso: 'Abrir chat', mensaje_sugerido: 'Sí, el viernes', fecha_origen: '2026-12-01' });
    expect(row).toMatchObject({ tipo: 'accion_propia', estado: 'backlog', notas: 'Mensaje sugerido: Sí, el viernes', esperando_desde: null });
  });
  it('chatWorthReviewing', () => {
    expect(chatWorthReviewing([msg(false, '👍')])).toBe(false);
    expect(chatWorthReviewing([msg(false, '¿vienes?')])).toBe(true);
  });
});

describe('WAHA: respuestas del historial', () => {
  it('ordena chats por fecha y acepta segundos o milisegundos', () => {
    const r = parseWahaChats([
      { id: 'a@c.us', name: 'A', lastMessage: { timestamp: 1765000000 } },
      { id: { _serialized: 'b@c.us' }, name: 'B', lastMessage: { timestamp: 1765100000000 } },
      { id: null },
    ]);
    expect(r.map((c) => c.chatId)).toEqual(['b@c.us', 'a@c.us']);
  });
  it('mensajes: del más antiguo al más nuevo, audios como [nota de voz]', () => {
    const r = parseWahaMessages([
      { id: '2', timestamp: 200, fromMe: true, body: 'te lo mando mañana' },
      { id: '1', timestamp: 100, fromMe: false, body: '', hasMedia: true, media: { mimetype: 'audio/ogg' } },
      { id: '3', timestamp: 300, fromMe: false, body: '' },
    ]);
    expect(r.map((m) => m.text)).toEqual(['[nota de voz]', 'te lo mando mañana']);
  });
});
