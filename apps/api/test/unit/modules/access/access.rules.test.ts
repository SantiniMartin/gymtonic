import { AccessResult } from '@prisma/client';
import { describe, expect, it } from 'vitest';
import { evaluateAccess } from '../../../../src/modules/access/access.rules.js';

const TODAY = new Date('2026-12-07T10:00:00.000Z');

describe('evaluateAccess (casos límite)', () => {
  it('0 impagas sin próximo vencimiento → ALLOWED sin aviso', () => {
    expect(evaluateAccess(0, null, TODAY)).toEqual({
      result: AccessResult.ALLOWED,
      reason: 'Al día',
      warning: null,
    });
  });

  it('0 impagas y vence en 6 días (fuera de ventana de 5 días) → ALLOWED sin aviso (Juan)', () => {
    const dueIn6Days = new Date('2026-12-13T00:00:00.000Z');
    expect(evaluateAccess(0, dueIn6Days, TODAY)).toEqual({
      result: AccessResult.ALLOWED,
      reason: 'Al día',
      warning: null,
    });
  });

  it('0 impagas y vence exactamente en 5 días (límite) → ALLOWED con aviso', () => {
    const dueIn5Days = new Date('2026-12-12T00:00:00.000Z');
    expect(evaluateAccess(0, dueIn5Days, TODAY)).toEqual({
      result: AccessResult.ALLOWED,
      reason: 'Al día (cuota vence el 12/12)',
      warning: 'Tu cuota vence el 12/12',
    });
  });

  it('0 impagas y vence en 3 días (Sofía) → ALLOWED con aviso', () => {
    const dueIn3Days = new Date('2026-12-10T00:00:00.000Z');
    expect(evaluateAccess(0, dueIn3Days, TODAY)).toEqual({
      result: AccessResult.ALLOWED,
      reason: 'Al día (cuota vence el 10/12)',
      warning: 'Tu cuota vence el 10/12',
    });
  });

  it('0 impagas y vence hoy (0 días) → ALLOWED con aviso', () => {
    const dueToday = new Date('2026-12-07T00:00:00.000Z');
    expect(evaluateAccess(0, dueToday, TODAY)).toEqual({
      result: AccessResult.ALLOWED,
      reason: 'Al día (cuota vence el 07/12)',
      warning: 'Tu cuota vence el 07/12',
    });
  });

  it('1 cuota impaga (Martín) → WARNED con aviso de deuda', () => {
    expect(evaluateAccess(1, new Date('2026-12-20T00:00:00.000Z'), TODAY)).toEqual({
      result: AccessResult.WARNED,
      reason: 'Adeuda 1 cuota',
      warning: 'Adeuda 1 cuota',
    });
  });

  it('2 cuotas impagas (Carla) → DENIED', () => {
    expect(evaluateAccess(2, null, TODAY)).toEqual({
      result: AccessResult.DENIED,
      reason: 'Adeuda 2 o más cuotas — acercate a mesa de entrada',
      warning: null,
    });
  });

  it('más de 2 cuotas impagas → DENIED', () => {
    expect(evaluateAccess(5, null, TODAY).result).toBe(AccessResult.DENIED);
  });
});
