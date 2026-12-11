import { describe, expect, it } from 'vitest';
import { guessDisponible, lineaResumen, paraPresentacion, resumenBusqueda, textoPresentacion } from '@/lib/cuentas';
import { resolveTag } from '@/lib/bot/notes';
import { deriveCuentas } from '@/lib/dashboard/use-dashboard';
import type { DashboardData } from '@/lib/dashboard/types';

describe('respuesta del broker → disponibilidad sugerida', () => {
  it('reconoce "sí sigue disponible" y "ya se rentó"', () => {
    expect(guessDisponible('Hola! Sí sigue disponible, ¿cuándo la quieres ver?')).toBe('si');
    expect(guessDisponible('Aún está disponible')).toBe('si');
    expect(guessDisponible('Sí, te mando fotos')).toBe('si');
    expect(guessDisponible('Lo siento, ya se rentó la semana pasada')).toBe('no');
    expect(guessDisponible('Ya no está disponible')).toBe('no');
    expect(guessDisponible('No está disponible por ahora')).toBe('no');
    expect(guessDisponible('¿De parte de quién?')).toBeNull();
    expect(guessDisponible('')).toBeNull();
  });
});

describe('búsqueda de espacios y presentación', () => {
  const now = Date.parse('2026-12-11T12:00:00Z');
  const ops = [
    { estado: 'interesa', disponible: 'si' as const, respondio_at: '2026-12-10', titulo: 'Nave Kabah', resumen: '1,900 m2', precio: '$88/m2', url: null, contacto_nombre: 'Broker Sol' },
    { estado: 'interesa', disponible: 'sin_confirmar' as const, respondio_at: null, esperando_desde: '2026-12-07T12:00:00Z', titulo: 'B', resumen: null, precio: null, url: null, contacto_nombre: null },
    { estado: 'esperando', disponible: 'sin_confirmar' as const, respondio_at: null, esperando_desde: '2026-12-08T12:00:00Z', titulo: 'C', resumen: null, precio: null, url: null, contacto_nombre: null },
    { estado: 'por_contactar', disponible: 'sin_confirmar' as const, respondio_at: null, titulo: 'D', resumen: null, precio: null, url: null, contacto_nombre: null },
    { estado: 'descartado', disponible: 'si' as const, respondio_at: '2026-12-01', titulo: 'E', resumen: null, precio: null, url: null, contacto_nombre: null },
  ];

  it('a la presentación pasan solo los que interesan Y están confirmados disponibles', () => {
    expect(paraPresentacion(ops).map((o) => o.titulo)).toEqual(['Nave Kabah']);
  });

  it('resume el estatus de los brokers para la tarjeta de la cuenta', () => {
    const r = resumenBusqueda(ops, now);
    expect(r).toMatchObject({ total: 4, porContactar: 1, esperando: 1, respondieron: 1, disponibles: 1, enPresentacion: 1, maxDiasEsperando: 3 });
    expect(lineaResumen(r)).toBe('1 por contactar · 1 esperando (hasta 3 d) · 1 respondió · 1 disponible · 1 para presentar');
    expect(lineaResumen(resumenBusqueda([], now))).toBe('');
  });

  it('arma el texto para pegar en la presentación', () => {
    expect(textoPresentacion('Heineken', 'Bodega Norte', paraPresentacion(ops))).toBe(
      'Heineken · Bodega Norte\nEspacios disponibles (1):\n1. Nave Kabah · $88/m2\n   1,900 m2\n   Broker: Broker Sol',
    );
  });
});

describe('#cuenta en WhatsApp', () => {
  const cuentas = [{ id: 'c1', nombre: 'Heineken' }, { id: 'c2', nombre: 'Mercado Libre' }, { id: 'c3', nombre: 'Lalur' }];
  const projects = [
    { id: 'p1', nombre: 'Bodega Norte', cuenta_id: 'c1' }, { id: 'p2', nombre: 'Oficinas', cuenta_id: 'c1' },
    { id: 'p3', nombre: 'Cross-dock Mérida', cuenta_id: 'c2' }, { id: 'p4', nombre: 'Casa', cuenta_id: null },
  ];
  it('un proyecto gana; una cuenta con un solo proyecto va a ese proyecto; con varios queda en la cuenta', () => {
    expect(resolveTag('bodega', projects, cuentas)).toEqual({ project: projects[0], cuenta: null });
    expect(resolveTag('mercadolibre', projects, cuentas)).toEqual({ project: projects[2], cuenta: null });
    expect(resolveTag('heineken', projects, cuentas)).toEqual({ project: null, cuenta: cuentas[0] });
    expect(resolveTag('lalur', projects, cuentas)).toEqual({ project: null, cuenta: cuentas[2] });
    expect(resolveTag('nada', projects, cuentas)).toEqual({ project: null, cuenta: null });
  });
});

describe('tarjetas de cuentas', () => {
  it('agrupa proyectos por cuenta y deja aparte los que no tienen', () => {
    const now = Date.parse('2026-12-11T12:00:00Z');
    const data = {
      cuentas: [
        { id: 'c1', nombre: 'Heineken', color: '#fff', notas: null, archivado: false, orden: 0, ultimo_movimiento_at: '2026-12-11T10:00:00Z' },
        { id: 'c2', nombre: 'Bruno', color: '#fff', notas: null, archivado: false, orden: 1, ultimo_movimiento_at: '2026-12-01T10:00:00Z' },
      ],
      projects: [
        { id: 'p1', nombre: 'Bodega', color: '#fff', archivado: false, orden: 0, area: 'trabajo', cuenta_id: 'c1', ultimo_movimiento_at: '2026-12-11T10:00:00Z' },
        { id: 'p2', nombre: 'Casa', color: '#fff', archivado: false, orden: 1, area: 'personal', cuenta_id: null },
      ],
      tasks: [
        { id: 't1', project_id: 'p1', estado: 'esperando', esperando_desde: '2026-12-09T12:00:00Z', created_at: '2026-12-01', urgencia: 'media' },
        { id: 't2', project_id: null, cuenta_id: 'c2', estado: 'backlog', titulo: 'Llamar a Bruno', created_at: '2026-12-01', urgencia: 'media' },
      ],
      opciones: [
        { project_id: 'p1', estado: 'esperando', disponible: 'sin_confirmar', respondio_at: null, task_id: 't1' },
        { project_id: 'p1', estado: 'interesa', disponible: 'si', respondio_at: '2026-12-10' },
      ],
      hechasPorProyecto: {},
    } as unknown as DashboardData;
    const r = deriveCuentas(data, now);
    const [hk, bruno] = r.cuentas;
    expect(hk.proyectos.map((p) => p.project.nombre)).toEqual(['Bodega']);
    expect(hk.proyectos[0].busqueda).toMatchObject({ esperando: 1, maxDiasEsperando: 2, enPresentacion: 1 });
    expect(hk.esperando).toBe(1);
    expect([bruno.tareas.length, bruno.quieto, bruno.diasQuieto]).toEqual([1, true, 10]);
    expect(r.sinCuenta.personal.map((p) => p.project.nombre)).toEqual(['Casa']);
  });
});

describe('dos WhatsApp', () => {
  it('el chat propio se reconoce según el WhatsApp por el que llegó el mensaje', async () => {
    const { isSelfChat } = await import('@/lib/bot/process-event');
    const settings = { wa_own_jid: '5215511111111@c.us', wa_empresa_own_jid: '5219982222222@c.us' };
    const ev = (chatId: string) => ({ fromMe: true, chatId, chatAltId: null, ownerJid: null }) as never;
    expect(isSelfChat({ settings, linea: 'empresa' } as never, ev('5219982222222@c.us'))).toBe(true);
    expect(isSelfChat({ settings, linea: 'empresa' } as never, ev('5215511111111@c.us'))).toBe(false);
    expect(isSelfChat({ settings } as never, ev('5215511111111@c.us'))).toBe(true);
  });
});
