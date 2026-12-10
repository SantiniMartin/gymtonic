import { describe, expect, it } from 'vitest';
import {
  computeCompatibility,
  formatDuration,
  slotsOverlap,
  sortSlots,
  summarizeAvailability,
  timeOptions,
  validateSlot,
  type TimeSlot,
} from '@/lib/schedule';

const slot = (dayOfWeek: number, startTime: string, endTime: string): TimeSlot => ({
  dayOfWeek,
  startTime,
  endTime,
});

describe('validateSlot', () => {
  it('acepta una franja válida', () => {
    expect(validateSlot(slot(1, '18:00', '19:30'), [])).toBeNull();
  });

  it('rechaza un rango invertido o vacío', () => {
    expect(validateSlot(slot(1, '19:30', '18:00'), [])).toMatch(/posterior/);
    expect(validateSlot(slot(1, '18:00', '18:00'), [])).toMatch(/posterior/);
  });

  it('rechaza el domingo y días inválidos (el diseño permite lunes a sábado)', () => {
    expect(validateSlot(slot(0, '10:00', '11:00'), [])).toMatch(/día/);
    expect(validateSlot(slot(9, '10:00', '11:00'), [])).toMatch(/día/);
  });

  it('detecta superposiciones en el mismo día pero permite tocarse en el borde', () => {
    const existing = [slot(1, '18:00', '19:30')];
    expect(validateSlot(slot(1, '19:00', '20:00'), existing)).toMatch(/superpone/);
    expect(validateSlot(slot(1, '19:30', '20:30'), existing)).toBeNull();
    expect(validateSlot(slot(2, '18:00', '19:30'), existing)).toBeNull();
  });

  it('al editar ignora la propia franja', () => {
    const existing = [slot(1, '18:00', '19:30'), slot(3, '18:00', '19:30')];
    expect(validateSlot(slot(1, '18:30', '20:00'), existing, 0)).toBeNull();
    expect(validateSlot(slot(1, '18:30', '20:00'), existing, 1)).toMatch(/superpone/);
  });
});

describe('slotsOverlap', () => {
  it('no se superponen días distintos', () => {
    expect(slotsOverlap(slot(1, '10:00', '12:00'), slot(2, '10:00', '12:00'))).toBe(false);
  });
});

describe('computeCompatibility', () => {
  const trainer = [slot(1, '16:00', '21:00'), slot(3, '16:00', '21:00'), slot(5, '08:00', '14:00')];
  const mine = [slot(1, '18:00', '19:30'), slot(3, '18:00', '19:30'), slot(5, '19:00', '20:30')];

  it('calcula el porcentaje de franjas cubiertas completas', () => {
    const result = computeCompatibility(mine, trainer);
    expect(result.percent).toBe(67);
    expect(result.uncovered).toEqual([slot(5, '19:00', '20:30')]);
  });

  it('100% cuando cubre todas, igual que la regla de la API', () => {
    expect(computeCompatibility(mine.slice(0, 2), trainer).percent).toBe(100);
  });

  it('una franja que sobresale de la disponibilidad no cuenta como cubierta', () => {
    expect(computeCompatibility([slot(1, '20:30', '21:30')], trainer).percent).toBe(0);
  });

  it('sin franjas no hay nada que comparar', () => {
    expect(computeCompatibility([], trainer).percent).toBe(100);
  });
});

describe('formatos', () => {
  it('formatDuration', () => {
    expect(formatDuration(90)).toBe('1 h 30 min');
    expect(formatDuration(60)).toBe('1 h');
    expect(formatDuration(45)).toBe('45 min');
  });

  it('timeOptions va de 05:00 a 23:30 cada 30 minutos', () => {
    const options = timeOptions();
    expect(options[0]).toBe('05:00');
    expect(options.at(-1)).toBe('23:30');
    expect(options).toContain('18:30');
  });

  it('sortSlots ordena por día y hora, con el domingo al final', () => {
    const sorted = sortSlots([
      slot(0, '09:00', '10:00'),
      slot(3, '18:00', '19:00'),
      slot(1, '20:00', '21:00'),
      slot(1, '08:00', '09:00'),
    ]);
    expect(sorted.map((s) => `${s.dayOfWeek}-${s.startTime}`)).toEqual([
      '1-08:00',
      '1-20:00',
      '3-18:00',
      '0-09:00',
    ]);
  });

  it('summarizeAvailability agrupa días consecutivos con el mismo horario', () => {
    const week = [1, 2, 3, 4, 5].map((d) => slot(d, '16:00', '21:00'));
    expect(summarizeAvailability([...week, slot(6, '09:00', '13:00')])).toBe(
      'Lun a Vie 16:00–21:00 · Sáb 09:00–13:00',
    );
    expect(summarizeAvailability([slot(1, '14:00', '20:00'), slot(3, '14:00', '20:00')])).toBe(
      'Lun 14:00–20:00 · Mié 14:00–20:00',
    );
  });
});
