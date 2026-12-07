import { describe, expect, it } from 'vitest';
import {
  addDaysToDateKey,
  localDateKey,
  localPeriod,
  msUntilNextLocalHour,
  zonedParts,
} from '../../../src/lib/gym-time.js';

const BA = 'America/Argentina/Buenos_Aires';
const at = (iso: string) => new Date(iso);
const HOUR = 60 * 60 * 1000;

describe('zonedParts', () => {
  it('convierte un instante UTC a la hora local de la zona (UTC-3)', () => {
    expect(zonedParts(at('2026-12-07T02:30:15.000Z'), BA)).toEqual({
      year: 2026,
      month: 12,
      day: 6,
      hour: 23,
      minute: 30,
      second: 15,
    });
  });

  it('la medianoche local es la hora 0 (no la 24)', () => {
    expect(zonedParts(at('2026-12-06T03:00:00.000Z'), BA).hour).toBe(0);
  });

  it('rechaza una zona horaria inexistente', () => {
    expect(() => zonedParts(at('2026-12-06T12:00:00.000Z'), 'No/Existe')).toThrow(RangeError);
  });
});

describe('localDateKey y localPeriod', () => {
  it('el día local puede ser anterior al día UTC', () => {
    const instant = at('2026-12-07T02:30:00.000Z');

    expect(localDateKey(instant, 'UTC')).toBe('2026-12-07');
    expect(localDateKey(instant, BA)).toBe('2026-12-06');
  });

  it('el mes local puede ser anterior al mes UTC (a fin de mes)', () => {
    const instant = at('2026-12-01T01:00:00.000Z');

    expect(localPeriod(instant, 'UTC')).toBe('2026-12');
    expect(localPeriod(instant, BA)).toBe('2026-11');
  });
});

describe('addDaysToDateKey', () => {
  it('suma días cruzando el cambio de año', () => {
    expect(addDaysToDateKey('2026-12-29', 5)).toBe('2027-01-03');
  });

  it('resta días cruzando el cambio de mes', () => {
    expect(addDaysToDateKey('2026-03-01', -1)).toBe('2026-02-28');
  });

  it('respeta los años bisiestos', () => {
    expect(addDaysToDateKey('2028-02-28', 1)).toBe('2028-02-29');
  });

  it('con 0 días devuelve el mismo día', () => {
    expect(addDaysToDateKey('2026-12-06', 0)).toBe('2026-12-06');
  });
});

describe('msUntilNextLocalHour', () => {
  it('si todavía no llegó la hora de hoy, cuenta hasta hoy (07:00 → 09:00 = 2 h)', () => {
    expect(msUntilNextLocalHour(9, BA, at('2026-12-06T10:00:00.000Z'))).toBe(2 * HOUR);
  });

  it('si ya pasó la hora de hoy, cuenta hasta mañana (12:00 → 09:00 = 21 h)', () => {
    expect(msUntilNextLocalHour(9, BA, at('2026-12-06T15:00:00.000Z'))).toBe(21 * HOUR);
  });

  it('a la hora exacta cuenta hasta mañana (24 h), para no correr dos veces', () => {
    expect(msUntilNextLocalHour(9, BA, at('2026-12-06T12:00:00.000Z'))).toBe(24 * HOUR);
  });

  it('descuenta los milisegundos del instante actual', () => {
    expect(msUntilNextLocalHour(9, BA, at('2026-12-06T10:00:00.500Z'))).toBe(2 * HOUR - 500);
  });

  it('funciona con UTC como zona', () => {
    expect(msUntilNextLocalHour(3, 'UTC', at('2026-12-06T01:00:00.000Z'))).toBe(2 * HOUR);
  });

  it('acota la hora al rango 0-23', () => {
    expect(msUntilNextLocalHour(99, BA, at('2026-12-06T10:00:00.000Z'))).toBe(16 * HOUR);
    expect(msUntilNextLocalHour(-5, BA, at('2026-12-06T10:00:00.000Z'))).toBe(17 * HOUR);
  });
});
