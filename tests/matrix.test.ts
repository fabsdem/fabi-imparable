import { describe, expect, it } from 'vitest';
import { parseCommand } from '@/lib/bot/commands';
import { brainDropRows } from '@/lib/bot/brain-drop';
import { staleProjectsLines } from '@/lib/bot/briefing';
import { deriveMatrix, deriveProjects } from '@/lib/dashboard/use-dashboard';
import type { DashboardData, DashTask, Project } from '@/lib/dashboard/types';
import { cuadranteDe, cuadranteFrom, extractTags, looksLikeBrainDrop, matchProject, normalizeTag, urgenciaDe } from '@/lib/matrix';

const today = '2026-12-10';

describe('matriz urgente/importante', () => {
  it('acomoda una nota según urgencia, fecha e importancia', () => {
    expect(cuadranteFrom({ urgencia: 'alta', fecha_limite: null, importante: true }, today)).toBe('ui');
    expect(cuadranteFrom({ urgencia: 'alta', fecha_limite: null, importante: false }, today)).toBe('un');
    expect(cuadranteFrom({ urgencia: 'media', fecha_limite: '2026-12-12', importante: true }, today)).toBe('ui'); // vence en 2 días
    expect(cuadranteFrom({ urgencia: 'media', fecha_limite: '2026-12-20', importante: true }, today)).toBe('in');
    expect(cuadranteFrom({ urgencia: 'baja', fecha_limite: null, importante: false }, today)).toBe('nn');
    // Si la IA no dice si es importante, se deduce de la urgencia
    expect(cuadranteFrom({ urgencia: 'media', fecha_limite: null }, today)).toBe('in');
    expect(cuadranteFrom({ urgencia: 'baja', fecha_limite: null }, today)).toBe('nn');
  });

  it('las tareas viejas sin cuadrante se acomodan por urgencia', () => {
    expect(cuadranteDe({ cuadrante: null, urgencia: 'alta' })).toBe('ui');
    expect(cuadranteDe({ cuadrante: null, urgencia: 'media' })).toBe('in');
    expect(cuadranteDe({ cuadrante: 'un', urgencia: 'baja' })).toBe('un');
    expect(urgenciaDe('un', 'baja')).toBe('alta');
    expect(urgenciaDe('in', 'alta')).toBe('media');
  });

  it('reparte el backlog en los 4 cuadrantes, lo que vence antes arriba', () => {
    const t = (p: Partial<DashTask>) => ({ id: Math.random().toString(), created_at: '2026-12-01', urgencia: 'media', fecha_limite: null, ...p }) as DashTask;
    const m = deriveMatrix([
      t({ titulo: 'b', cuadrante: 'ui', fecha_limite: '2026-12-15' }),
      t({ titulo: 'a', cuadrante: 'ui', fecha_limite: '2026-12-11' }),
      t({ titulo: 'c', urgencia: 'baja' }),
    ]);
    expect(m.ui.map((x) => x.titulo)).toEqual(['a', 'b']);
    expect(m.nn).toHaveLength(1);
    expect(m.in).toHaveLength(0);
  });
});

describe('#proyecto en WhatsApp', () => {
  const projects = [
    { id: '1', nombre: 'CREX' }, { id: '2', nombre: 'Casa' }, { id: '3', nombre: 'Local para cafetería de Ana' }, { id: '4', nombre: 'Casa de la playa' },
  ];

  it('saca las etiquetas y deja el texto limpio', () => {
    expect(extractTags('#crex mandar la propuesta a Luis')).toEqual({ tags: ['crex'], clean: 'mandar la propuesta a Luis' });
    expect(extractTags('pagar luz #casa')).toEqual({ tags: ['casa'], clean: 'pagar luz' });
    expect(extractTags('sin etiqueta, pero con # suelto')).toEqual({ tags: [], clean: 'sin etiqueta, pero con # suelto' });
    expect(extractTags('#Cafetería llamar')).toEqual({ tags: ['Cafetería'], clean: 'llamar' });
  });

  it('encuentra el proyecto aunque la etiqueta sea parcial, sin tildes ni espacios', () => {
    expect(matchProject('crex', projects)?.id).toBe('1');
    expect(matchProject('CASA', projects)?.id).toBe('2'); // exacto gana a "Casa de la playa"
    expect(matchProject('casadela', projects)?.id).toBe('4');
    expect(matchProject('cafeteria', projects)?.id).toBe('3');
    expect(matchProject('localpara', projects)?.id).toBe('3');
    expect(matchProject('gimnasio', projects)).toBeNull();
    expect(normalizeTag('Local · Kabah ñ')).toBe('localkabahn') // ñ y n cuentan igual;
  });

  it('entiende "mover a #x" solo con la #', () => {
    expect(parseCommand('mover a #personal')).toEqual({ type: 'move', tag: 'personal' });
    expect(parseCommand('Muévelo a #Casa de la playa')).toEqual({ type: 'move', tag: 'Casa de la playa' });
    expect(parseCommand('pásala a #crex.')).toEqual({ type: 'move', tag: 'crex' });
    expect(parseCommand('pasar a recoger a mamá')).toBeNull();
    expect(parseCommand('cambiar')).toEqual({ type: 'low_energy' });
  });
});

describe('Brain Drop', () => {
  it('una lista de 3 o más líneas es un Brain Drop; una nota normal no', () => {
    expect(looksLikeBrainDrop('pagar luz\nllamar a Ana\nbuscar dentista')).toBe(true);
    expect(looksLikeBrainDrop('pagar luz\n\nllamar a Ana')).toBe(false);
    expect(looksLikeBrainDrop('mañana pagar el predial')).toBe(false);
  });

  it('arma las tareas con cuadrante, proyecto y sube a Musts solo lo urgente que vence hoy', () => {
    const projects = [{ id: 'p1', nombre: 'Local para Ana' }, { id: 'p2', nombre: 'Casa' }];
    const it_ = (p: object) => ({ titulo: 'X', primer_paso: 'Abrir', cuadrante: 'in', proyecto: null, fecha_limite: null, es_micro: false, ...p });
    const rows = brainDropRows({ items: [
      it_({ titulo: 'Mandar fotos', cuadrante: 'ui', proyecto: 'Local para Ana', fecha_limite: today }),
      it_({ titulo: 'Pagar luz', proyecto: 'casa' }),
      it_({ titulo: 'Ver serie', cuadrante: 'nn', proyecto: 'Inventado' }),
      it_({ titulo: 'Contestar encuesta', cuadrante: 'un', fecha_limite: '2026-12-11' }),
    ] } as never, projects, null, 'u1', today);
    expect(rows.map((r) => [r.titulo, r.project_id, r.cuadrante, r.urgencia, r._hoy])).toEqual([
      ['Mandar fotos', 'p1', 'ui', 'alta', true],
      ['Pagar luz', 'p2', 'in', 'media', false],
      ['Ver serie', null, 'nn', 'baja', false],
      ['Contestar encuesta', null, 'un', 'alta', false],
    ]);
    expect(rows.every((r) => r.estado === 'backlog' && r.origen === 'brain_drop')).toBe(true);
  });

  it('si eligió un proyecto en la app, todo va ahí y no pasa de 15', () => {
    const items = Array.from({ length: 20 }, (_, i) => ({ titulo: `T${i}`, primer_paso: 'Abrir', cuadrante: 'in', proyecto: null, fecha_limite: null, es_micro: false }));
    const rows = brainDropRows({ items } as never, [], { id: 'pX', nombre: 'CREX' }, 'u1', today);
    expect(rows).toHaveLength(15);
    expect(rows.every((r) => r.project_id === 'pX')).toBe(true);
  });
});

describe('panel de proyectos', () => {
  const now = Date.parse('2026-12-10T12:00:00Z');
  const p = (x: Partial<Project>) => ({ color: '#fff', archivado: false, orden: 0, ...x }) as Project;
  const t = (x: Partial<DashTask>) => ({ id: Math.random().toString(), created_at: '2026-12-01', urgencia: 'media', estado: 'backlog', ...x }) as DashTask;
  const data = {
    projects: [
      p({ id: 'a', nombre: 'Casa', area: 'personal', importancia: 'baja', ultimo_movimiento_at: '2026-11-28T12:00:00Z' }),
      p({ id: 'b', nombre: 'Local Ana', area: 'trabajo', importancia: 'alta', ultimo_movimiento_at: '2026-12-10T10:00:00Z' }),
      p({ id: 'c', nombre: 'Newsletter', area: 'trabajo', importancia: 'media', ultimo_movimiento_at: '2026-12-08T10:00:00Z' }),
      p({ id: 'd', nombre: 'Viejo', archivado: true }),
      p({ id: 'e', nombre: 'Sin área' }),
    ],
    tasks: [
      t({ project_id: 'b', titulo: 'Algo de después', cuadrante: 'nn' }),
      t({ project_id: 'b', titulo: 'Revisar opciones', cuadrante: 'ui', created_at: '2026-12-05' }),
      t({ project_id: 'b', estado: 'esperando', contacto_respondio_at: '2026-12-10' }),
      t({ project_id: 'a', titulo: 'Comprar filtros' }),
    ],
    hechasPorProyecto: { b: 1, a: 3 },
  } as unknown as DashboardData;

  it('separa Trabajo y Personal, ordena por importancia y elige UN siguiente paso', () => {
    const r = deriveProjects(data, now);
    expect(r.trabajo.map((s) => s.project.nombre)).toEqual(['Local Ana', 'Newsletter']);
    expect(r.personal.map((s) => s.project.nombre)).toEqual(['Sin área', 'Casa']);
    const ana = r.trabajo[0];
    expect(ana.siguiente?.titulo).toBe('Revisar opciones');
    expect(ana.avance).toBe(25); // 1 hecha de 4
    expect([ana.esperando, ana.respondieron]).toEqual([1, 1]);
    const casa = r.personal[1];
    expect([casa.diasQuieto, casa.quieto, casa.avance]).toEqual([12, true, 75]);
  });

  it('el resumen de la mañana avisa máximo 2 proyectos quietos, sin culpa', () => {
    expect(staleProjectsLines([
      { nombre: 'A', dias: 8, paso: 'Llamar a Luis' },
      { nombre: 'B', dias: 3, paso: null },
      { nombre: 'C', dias: 20, paso: null },
      { nombre: 'D', dias: 9, paso: 'x' },
    ])).toEqual([
      '📁 C lleva 20 días quieto. Elige un paso pequeño en la app.',
      '📁 D lleva 9 días quieto. Paso: x',
    ]);
  });
});
