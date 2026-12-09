import { describe, expect, it } from 'vitest';
import { parseWebhook, sameJid } from '@/lib/whatsapp';

describe('sameJid', () => {
  it('trata @c.us y @s.whatsapp.net como la misma cuenta', () => {
    expect(sameJid('5215512345678@c.us', '5215512345678@s.whatsapp.net')).toBe(true);
  });
  it('ignora el sufijo de dispositivo', () => {
    expect(sameJid('5215512345678:12@s.whatsapp.net', '5215512345678@s.whatsapp.net')).toBe(true);
  });
  it('no confunde @lid con un número', () => {
    expect(sameJid('123@lid', '123@s.whatsapp.net')).toBe(false);
  });
});

describe('Evolution API', () => {
  const base = {
    event: 'messages.upsert', instance: 'fabi', sender: '5215512345678@s.whatsapp.net',
    data: { key: { remoteJid: '5215512345678@s.whatsapp.net', fromMe: true, id: 'ABC' },
      pushName: 'Fabi', message: { conversation: 'comprar pan' }, messageTimestamp: 1765250000 },
  };
  it('normaliza un texto propio', () => {
    const ev = parseWebhook(base);
    expect(ev).toMatchObject({ type: 'message', provider: 'evolution', messageId: 'ABC', fromMe: true, kind: 'text', text: 'comprar pan', ownerJid: base.sender });
  });
  it('acepta el nombre de evento en mayúsculas (MESSAGES_UPSERT)', () => {
    expect(parseWebhook({ ...base, event: 'MESSAGES_UPSERT' })?.type).toBe('message');
  });
  it('detecta audio y base64', () => {
    const ev = parseWebhook({ ...base, data: { ...base.data, message: { audioMessage: { mimetype: 'audio/ogg; codecs=opus' }, base64: 'AAAA' } } });
    expect(ev).toMatchObject({ kind: 'audio', audio: { mimeType: 'audio/ogg; codecs=opus', base64: 'AAAA' } });
  });
  it('ignora reacciones y ediciones', () => {
    expect(parseWebhook({ ...base, data: { ...base.data, message: { reactionMessage: {} } } })).toBeNull();
    expect(parseWebhook({ ...base, data: { ...base.data, message: { protocolMessage: {} } } })).toBeNull();
  });
  it('marca grupos y estados', () => {
    expect(parseWebhook({ ...base, data: { ...base.data, key: { ...base.data.key, remoteJid: '1203@g.us' } } })).toMatchObject({ isGroup: true });
    expect(parseWebhook({ ...base, data: { ...base.data, key: { ...base.data.key, remoteJid: 'status@broadcast' } } })).toMatchObject({ isStatusOrBroadcast: true });
  });
  it('normaliza connection.update', () => {
    expect(parseWebhook({ event: 'connection.update', instance: 'fabi', data: { state: 'open' } })).toMatchObject({ type: 'connection', estado: 'conectado' });
  });
});

describe('WAHA', () => {
  const base = {
    event: 'message.any', session: 'default', me: { id: '5215512345678@c.us' },
    payload: { id: 'true_5215512345678@c.us_XYZ', from: '5215512345678@c.us', to: '5215512345678@c.us', fromMe: true, body: 'llamar al dentista', hasMedia: false, timestamp: 1765250000 },
  };
  it('normaliza un texto propio', () => {
    expect(parseWebhook(base)).toMatchObject({ provider: 'waha', instance: 'default', messageId: base.payload.id, fromMe: true, kind: 'text', text: 'llamar al dentista', ownerJid: '5215512345678@c.us' });
  });
  it('usa "from" como chat cuando el mensaje es de un tercero', () => {
    const ev = parseWebhook({ ...base, payload: { ...base.payload, fromMe: false, from: '999@lid', to: '5215512345678@c.us', _data: { notifyName: 'Ana' } } });
    expect(ev).toMatchObject({ chatId: '999@lid', senderName: 'Ana', fromMe: false });
  });
  it('detecta notas de voz', () => {
    const ev = parseWebhook({ ...base, payload: { ...base.payload, body: '', hasMedia: true, media: { url: 'http://waha/api/files/a.oga', mimetype: 'audio/ogg; codecs=opus' } } });
    expect(ev).toMatchObject({ kind: 'audio', audio: { url: 'http://waha/api/files/a.oga' } });
  });
  it('normaliza session.status', () => {
    expect(parseWebhook({ event: 'session.status', session: 'default', payload: { status: 'SCAN_QR_CODE' } })).toMatchObject({ estado: 'esperando_qr' });
  });
  it('ignora cuerpos desconocidos', () => {
    expect(parseWebhook({ hola: 1 })).toBeNull();
  });
});
