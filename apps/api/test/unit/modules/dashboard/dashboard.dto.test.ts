import { describe, expect, it } from 'vitest';
import { HttpError } from '../../../../src/lib/http-error.js';
import { DashboardQueryDto } from '../../../../src/modules/dashboard/dashboard.dto.js';

const NOW = new Date('2026-12-08T15:00:00.000Z');

describe('DashboardQueryDto', () => {
  it('sin parámetros usa el mes en curso', () => {
    const dto = DashboardQueryDto.fromQuery({}, NOW);
    expect(dto.from).toBe('2026-12-01');
    expect(dto.to).toBe('2026-12-31');
  });

  it('el mes en curso se calcula en hora de Argentina', () => {
    // 01:00 UTC del 1 de enero todavía es 31 de diciembre en Argentina.
    const dto = DashboardQueryDto.fromQuery({}, new Date('2027-01-01T01:00:00.000Z'));
    expect(dto.from).toBe('2026-12-01');
  });

  it('acepta un rango válido y calcula los límites en UTC-3', () => {
    const dto = DashboardQueryDto.fromQuery({ from: '2026-11-01', to: '2026-11-30' }, NOW);
    expect(dto.fromDate).toEqual(new Date('2026-11-01T03:00:00.000Z'));
    expect(dto.toExclusive).toEqual(new Date('2026-12-01T03:00:00.000Z'));
    expect(dto.fromPeriod).toBe('2026-11');
    expect(dto.toPeriod).toBe('2026-11');
  });

  it.each([
    [{ from: '2026-11-01' }],
    [{ to: '2026-11-30' }],
    [{ from: 'hola', to: '2026-11-30' }],
    [{ from: '2026-02-30', to: '2026-03-01' }],
    [{ from: '2026-12-01', to: '2026-11-01' }],
    [{ from: '2025-01-01', to: '2026-12-31' }],
  ])('rechaza %j', (query) => {
    expect(() => DashboardQueryDto.fromQuery(query, NOW)).toThrow(HttpError);
  });

  it('el error es un 400', () => {
    try {
      DashboardQueryDto.fromQuery({ from: 'x', to: 'y' }, NOW);
      expect.fail('debería lanzar');
    } catch (err) {
      expect((err as HttpError).status).toBe(400);
      expect((err as HttpError).details).toHaveLength(2);
    }
  });
});
