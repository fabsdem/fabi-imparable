import { describe, expect, it } from 'vitest';
import { normalizarUrlRailway } from '@/lib/whatsapp/railway';
import { parseWahaWebhook } from '@/lib/whatsapp/waha';
import { esDeEmpresa } from '@/lib/bot/process-event';
import type { UserSettings } from '@/lib/types';

describe('normalizarUrlRailway', () => {
  it('acepta lo que se copia de Railway', () => {
    expect(normalizarUrlRailway('waha-empresa.up.railway.app')).toBe('https://waha-empresa.up.railway.app');
    expect(normalizarUrlRailway(' https://Waha-Copia.up.railway.app/dashboard ')).toBe('https://waha-copia.up.railway.app');
  });
  it('rechaza otras direcciones', () => {
    expect(normalizarUrlRailway('')).toBeNull();
    expect(normalizarUrlRailway('https://evil.com')).toBeNull();
    expect(normalizarUrlRailway('https://up.railway.app.evil.com')).toBeNull();
    expect(normalizarUrlRailway('https://a.b.up.railway.app')).toBeNull();
  });
});

describe('línea de la empresa', () => {
  const s = { wa_own_jid: '5219991111111@c.us', wa_empresa_own_jid: '5219992222222@c.us' } as UserSettings;

  it('la metadata de la sesión marca la empresa', () => {
    const ev = parseWahaWebhook({ event: 'session.status', session: 'default', metadata: { 'fabi.linea': 'empresa' }, payload: { status: 'SCAN_QR_CODE' } });
    expect(ev?.lineaMeta).toBe('empresa');
    expect(esDeEmpresa(s, ev!)).toBe(true);
    const personal = parseWahaWebhook({ event: 'session.status', session: 'default', payload: { status: 'WORKING' } });
    expect(personal?.lineaMeta).toBeUndefined();
  });

  it('reconoce el número conectado', () => {
    expect(esDeEmpresa(s, { ownerJid: '5219992222222@c.us' })).toBe(true);
    expect(esDeEmpresa(s, { ownerJid: '5219991111111@c.us' })).toBe(false);
    expect(esDeEmpresa(s, { ownerJid: '5219993333333@c.us' })).toBe(false);
    expect(esDeEmpresa(s, {})).toBe(false);
  });
});
