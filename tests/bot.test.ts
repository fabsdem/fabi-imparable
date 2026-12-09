import { describe, expect, it } from 'vitest';
import { parseCommand } from '@/lib/bot/commands';
import { botText, briefingEsValido, briefingFallback, formatTop3, startsWithBot } from '@/lib/bot/format';

describe('comandos rápidos', () => {
  it.each([
    ['1', { type: 'done', slot: 1 }],
    [' 3 ', { type: 'done', slot: 3 }],
    ['Posponer 2', { type: 'postpone', slot: 2 }],
    ['posponer2', { type: 'postpone', slot: 2 }],
    ['CAMBIAR', { type: 'low_energy' }],
    ['lista.', { type: 'list' }],
    ['ok a', { type: 'inbox_ok', code: 'A' }],
    ['Sí B', { type: 'inbox_ok', code: 'B' }],
    ['no c', { type: 'inbox_no', code: 'C' }],
    ['editar A ¡Claro! Nos vemos a las 10', { type: 'inbox_edit', code: 'A', text: '¡Claro! Nos vemos a las 10' }],
    ['Editar b: Perfecto,\nmañana', { type: 'inbox_edit', code: 'B', text: 'Perfecto,\nmañana' }],
  ])('"%s"', (input, expected) => expect(parseCommand(input)).toEqual(expected));

  it.each(['4', '12', 'posponer 4', 'lista de compras', 'cambiar el aceite', '', 'ok', 'no se me olvide el pan', 'editar A'])('"%s" no es comando', (t) => {
    expect(parseCommand(t)).toBeNull();
  });
});

describe('prefijo 🤖', () => {
  it('lo agrega una sola vez', () => {
    expect(botText('Hola')).toBe('🤖 Hola');
    expect(botText('🤖 Hola')).toBe('🤖 Hola');
  });
  it('detecta mensajes del bot con espacios al inicio', () => {
    expect(startsWithBot('  🤖 Guardado')).toBe(true);
    expect(startsWithBot('Guardado 🤖')).toBe(false);
  });
});

describe('resumen matutino', () => {
  const input = {
    nombre: 'Fabi',
    top3: [{ slot: 2, titulo: 'B', primer_paso: 'paso B', urgencia: 'media' }, { slot: 1, titulo: 'A', primer_paso: 'paso A', urgencia: 'alta' }],
    seguimientos: [{ contacto: 'Lucía', titulo: 'Contrato', dias_esperando: 4 }],
    buzon_pendientes: 1,
    modo_baja_energia: false,
    micro_tarea: null,
  };
  it('la plantilla de respaldo cumple las reglas', () => {
    const m = briefingFallback(input);
    expect(briefingEsValido(m)).toBe(true);
    expect(m).toContain('1. A → paso A ⚡');
    expect(m.indexOf('1. A')).toBeLessThan(m.indexOf('2. B'));
    expect(m).toContain('📥 1 mensaje por aprobar');
    expect(m).not.toMatch(/\n{3,}/);
  });
  it('modo baja energía muestra una sola cosa', () => {
    const m = briefingFallback({ ...input, modo_baja_energia: true, micro_tarea: { titulo: 'Agua', primer_paso: 'Llenar un vaso' } });
    expect(m).toContain('*Modo suave:* solo una cosa → Llenar un vaso');
    expect(m).not.toContain('Hoy, solo esto');
  });
  it('rechaza mensajes sin 🤖, con 🤖 repetido o muy largos', () => {
    expect(briefingEsValido('Hola')).toBe(false);
    expect(briefingEsValido('🤖 a 🤖 b')).toBe(false);
    expect(briefingEsValido('🤖 ' + 'x'.repeat(900))).toBe(false);
  });
  it('lista vacía no culpa', () => {
    expect(formatTop3([])).toBe('🤖 Hoy no hay prioridades. Elige una del backlog cuando quieras, sin prisa.');
  });
});

import { inboxCardText } from '@/lib/bot/inbox';
import { fechaCorta, worthAnalyzing } from '@/lib/bot/outgoing';

describe('tarjeta del buzón en WhatsApp', () => {
  it('muestra la letra y los comandos', () => {
    const t = inboxCardText('A', 'Ana', '¿Nos vemos mañana?', 'Sí, a las 10.');
    expect(t).toContain('📥 *Ana*: "¿Nos vemos mañana?"');
    expect(t).toContain('ok A · editar A tu texto · no A');
  });
  it('si el borrador tiene huecos, no ofrece "ok"', () => {
    const t = inboxCardText('B', 'Mark', 'When?', 'I can at [hora].');
    expect(t).not.toContain('ok B');
    expect(t).toContain('editar B');
  });
  it('recorta mensajes largos', () => {
    expect(inboxCardText('C', null, 'x'.repeat(300), 'ok').length).toBeLessThan(260);
  });
});

describe('mensajes salientes', () => {
  it('ignora mensajes muy cortos o solo emojis', () => {
    expect(worthAnalyzing('ok 👍')).toBe(false);
    expect(worthAnalyzing('jajaja')).toBe(false);
    expect(worthAnalyzing('mañana te lo mando')).toBe(true);
  });
  it('formatea fechas cortas en español', () => {
    expect(fechaCorta('2026-12-11')).toMatch(/^vie 11$/);
  });
});
