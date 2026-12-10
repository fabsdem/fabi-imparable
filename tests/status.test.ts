import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/env', () => ({ env: { wahaUrl: 'https://waha.test', wahaKey: 'k' } }));
import { wahaClient, wahaEstado } from '@/lib/whatsapp/waha';

afterEach(() => vi.unstubAllGlobals());

function stubFetch(status: number, body: unknown) {
  const f = vi.fn(async () => new Response(JSON.stringify(body), { status }));
  vi.stubGlobal('fetch', f);
  return f;
}

describe('estado de WhatsApp consultado al puente', () => {
  it('traduce los estados de WAHA', () => {
    expect(wahaEstado('WORKING').estado).toBe('conectado');
    expect(wahaEstado('SCAN_QR_CODE').estado).toBe('esperando_qr');
    expect(wahaEstado('STOPPED').estado).toBe('desconectado');
  });

  it('sesión WORKING → conectado, con el número propio', async () => {
    const f = stubFetch(200, { name: 'default', status: 'WORKING', me: { id: '5219981234567@c.us' } });
    const st = await wahaClient('default').getStatus();
    expect(st).toEqual({ estado: 'conectado', ownerJid: '5219981234567@c.us' });
    expect(f).toHaveBeenCalledWith('https://waha.test/api/sessions/default', expect.anything());
  });

  it('sesión inexistente (nombre distinto) → avisa noExiste', async () => {
    stubFetch(404, { message: 'not found' });
    expect(await wahaClient('FABI').getStatus()).toEqual({ estado: 'desconectado', noExiste: true });
  });

  it('clave incorrecta → lanza con el código', async () => {
    stubFetch(401, {});
    await expect(wahaClient('default').getStatus()).rejects.toMatchObject({ status: 401 });
  });
});
