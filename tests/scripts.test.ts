import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseWebhook } from '@/lib/whatsapp';
import { isSelfChat } from '@/lib/bot/process-event';

const body = (n: number) => JSON.parse(readFileSync(`/tmp/cap/body${n}.json`, 'utf8'));

describe.skipIf(!existsSync('/tmp/cap/body3.json'))('scripts/probar-webhook.sh genera payloads válidos', () => {
  it('ping', () => {
    expect(parseWebhook(body(1))).toMatchObject({ type: 'message', instance: '__instancia_que_no_existe__' });
  });
  it('nota WAHA en el chat propio', () => {
    const ev = parseWebhook(body(2));
    expect(ev).toMatchObject({ provider: 'waha', instance: 'default', fromMe: true, text: 'mañana pagar "el" internet' });
    const settings = { wa_own_jid: null, wa_own_lid: null } as never;
    expect(isSelfChat({ userId: 'u', today: '', settings }, ev as never)).toBe(true);
  });
  it('nota Evolution en el chat propio', () => {
    const ev = parseWebhook(body(3));
    expect(ev).toMatchObject({ provider: 'evolution', instance: 'fabi', fromMe: true, text: 'llamar a Ana' });
    const settings = { wa_own_jid: null, wa_own_lid: null } as never;
    expect(isSelfChat({ userId: 'u', today: '', settings }, ev as never)).toBe(true);
  });
});
