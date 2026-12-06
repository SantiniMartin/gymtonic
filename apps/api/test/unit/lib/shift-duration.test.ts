import { describe, expect, it } from 'vitest';
import { shiftDurationMinutes } from '../../../src/lib/shift-duration.js';

const at = (iso: string) => new Date(iso);

describe('shiftDurationMinutes', () => {
  it('calcula los minutos de un turno de 4 horas (como los del seed)', () => {
    expect(
      shiftDurationMinutes(at('2026-12-04T10:00:00.000Z'), at('2026-12-04T14:00:00.000Z')),
    ).toBe(240);
  });

  it('devuelve 0 si el egreso es en el mismo instante', () => {
    expect(
      shiftDurationMinutes(at('2026-12-04T10:00:00.000Z'), at('2026-12-04T10:00:00.000Z')),
    ).toBe(0);
  });

  it('redondea al minuto más cercano (30 s redondea hacia arriba)', () => {
    expect(
      shiftDurationMinutes(at('2026-12-04T10:00:00.000Z'), at('2026-12-04T10:01:30.000Z')),
    ).toBe(2);
  });

  it('redondea hacia abajo si pasaron menos de 30 s de más', () => {
    expect(
      shiftDurationMinutes(at('2026-12-04T10:00:00.000Z'), at('2026-12-04T10:01:29.000Z')),
    ).toBe(1);
  });

  it('cuenta correctamente un turno que cruza la medianoche', () => {
    expect(
      shiftDurationMinutes(at('2026-12-04T22:00:00.000Z'), at('2026-12-05T02:30:00.000Z')),
    ).toBe(270);
  });

  it('rechaza un egreso anterior al ingreso', () => {
    expect(() =>
      shiftDurationMinutes(at('2026-12-04T10:00:00.000Z'), at('2026-12-04T09:59:00.000Z')),
    ).toThrow(RangeError);
  });

  it('rechaza fechas inválidas', () => {
    expect(() =>
      shiftDurationMinutes(new Date('no es una fecha'), at('2026-12-04T10:00:00.000Z')),
    ).toThrow(RangeError);
  });
});
