import { describe, expect, it } from 'vitest';
import { parseCommand } from '@/lib/bot/commands';
import { optionLine, recentNote, searchSummary, uniqueName } from '@/lib/bot/project';

describe('proyectos desde un mensaje', () => {
  it('entiende "búscalo" y "haz proyecto", solos o con el mensaje', () => {
    expect(parseCommand('Búscalo')).toEqual({ type: 'project', search: true, text: null });
    expect(parseCommand('buscalo.')).toEqual({ type: 'project', search: true, text: null });
    expect(parseCommand('haz proyecto')).toEqual({ type: 'project', search: false, text: null });
    expect(parseCommand('Hazme un proyecto: busco local de 80 m2 en el centro')).toEqual({
      type: 'project', search: false, text: 'busco local de 80 m2 en el centro',
    });
    expect(parseCommand('búscalo: casa en renta en Tulum, 3 recámaras')).toMatchObject({ type: 'project', search: true, text: 'casa en renta en Tulum, 3 recámaras' });
  });

  it('entiende "contacta 1 3"', () => {
    expect(parseCommand('contacta 1 3')).toEqual({ type: 'contact_options', nums: [1, 3] });
    expect(parseCommand('Contacta 2, 4 y 5')).toEqual({ type: 'contact_options', nums: [2, 4, 5] });
    expect(parseCommand('contacta 2')).toEqual({ type: 'contact_options', nums: [2] });
  });

  it('no confunde notas normales con comandos', () => {
    expect(parseCommand('buscar las llaves del coche')).toBeNull();
    expect(parseCommand('contactar al plomero mañana')).toBeNull();
  });

  it('"búscalo" solo usa la nota anterior si tiene menos de 30 minutos', () => {
    const now = new Date('2026-12-10T18:00:00Z');
    expect(recentNote({ ultima_nota_texto: 'busco local', ultima_nota_at: '2026-12-10T17:45:00Z' }, now)).toBe('busco local');
    expect(recentNote({ ultima_nota_texto: 'busco local', ultima_nota_at: '2026-12-10T17:00:00Z' }, now)).toBeNull();
    expect(recentNote({ ultima_nota_texto: null, ultima_nota_at: null }, now)).toBeNull();
  });

  it('no repite nombres de proyecto', () => {
    expect(uniqueName('Local para Ana', ['Casa'])).toBe('Local para Ana');
    expect(uniqueName('Local para Ana', ['local para ana', 'Local para Ana 2'])).toBe('Local para Ana 3');
  });

  it('resume la búsqueda con números para contactar', () => {
    const r = searchSummary([
      { numero: 1, titulo: 'Local 85 m2 en Av. Tulum', precio: '$24,000/mes', telefono: '9981234567' },
      { numero: 2, titulo: 'Plaza Las Palmas', precio: null, telefono: null },
    ]);
    expect(r).toContain('Encontré 2 opciones:');
    expect(r).toContain(optionLine({ numero: 1, titulo: 'Local 85 m2 en Av. Tulum', precio: '$24,000/mes', telefono: '9981234567' }));
    expect(r).toContain('contacta 1');
    expect(searchSummary([])).toContain('no encontré');
  });
});
