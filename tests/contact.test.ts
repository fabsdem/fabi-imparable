import { describe, expect, it } from 'vitest';
import { looksLikeContactText, normalizePhone, ownCountryCode, prettyPhone } from '@/lib/bot/contact';
import { questionsNote } from '@/lib/bot/format';
import { parseWahaWebhook } from '@/lib/whatsapp/waha';

describe('contactar desde una foto o un texto', () => {
  it('saca el código de país del número propio o de la zona horaria', () => {
    expect(ownCountryCode('5219981234567@c.us', 'UTC')).toBe('52');
    expect(ownCountryCode('529981234567@s.whatsapp.net', 'UTC')).toBe('52');
    expect(ownCountryCode('13055551234@c.us', 'America/New_York')).toBe('1');
    expect(ownCountryCode(null, 'America/Cancun')).toBe('52');
    expect(ownCountryCode('123456789012345@lid', 'America/Bogota')).toBeNull();
  });

  it('normaliza teléfonos de letreros', () => {
    expect(normalizePhone('998 123 4567', '52')).toBe('529981234567');
    expect(normalizePhone('(998) 123-45-67', '52')).toBe('529981234567');
    expect(normalizePhone('+52 1 998 123 4567', '52')).toBe('529981234567');
    expect(normalizePhone('044 998 123 4567', '52')).toBe('529981234567');
    expect(normalizePhone('+1 305 555 1234', '52')).toBe('13055551234');
    expect(normalizePhone('12345', '52')).toBeNull();
    expect(normalizePhone('998 123 4567', null)).toBe('9981234567');
  });

  it('muestra el número legible', () => {
    expect(prettyPhone('529981234567')).toBe('+52 998 123 4567');
  });

  it('solo manda a la IA de contacto los textos con teléfono y verbo de contactar', () => {
    expect(looksLikeContactText('contáctalo al 998 123 4567 para el local')).toBe(true);
    expect(looksLikeContactText('Escríbele a 9981234567 por la casa')).toBe(true);
    expect(looksLikeContactText('pagar la luz 998')).toBe(false);
    expect(looksLikeContactText('llamar a mamá mañana')).toBe(false);
  });

  it('anota las preguntas en la tarea', () => {
    expect(questionsNote(['¿Sigue disponible?', '¿Comparten comisión?'])).toBe('Preguntas:\n• ¿Sigue disponible?\n• ¿Comparten comisión?');
    expect(questionsNote([])).toBe('');
  });

  it('WAHA: una foto con pie de foto trae la imagen y el texto', () => {
    const ev = parseWahaWebhook({
      event: 'message.any', session: 'default', me: { id: '5219981111111@c.us' },
      payload: {
        id: 'true_5219981111111@c.us_ABC', fromMe: true, from: '5219981111111@c.us', to: '5219981111111@c.us',
        body: 'contáctalo para el local', hasMedia: true, timestamp: 1765390000,
        media: { url: 'https://waha.test/api/files/abc.jpeg', mimetype: 'image/jpeg' },
      },
    });
    expect(ev).toMatchObject({ type: 'message', kind: 'text', text: 'contáctalo para el local', image: { mimeType: 'image/jpeg', url: 'https://waha.test/api/files/abc.jpeg' } });
  });
});
