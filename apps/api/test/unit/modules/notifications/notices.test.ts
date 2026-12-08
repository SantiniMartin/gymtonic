import { describe, expect, it } from 'vitest';
import { noticeFor, type UnpaidInvoice } from '../../../../src/modules/notifications/notices.js';

const TODAY = '2026-12-10';

const pending = (dueDate: string): UnpaidInvoice => ({ dueDate, status: 'PENDING' });
const overdue = (dueDate: string): UnpaidInvoice => ({ dueDate, status: 'OVERDUE' });

describe('noticeFor', () => {
  it('sin cuotas sin pagar no corresponde ningún aviso', () => {
    expect(noticeFor([], TODAY)).toBeNull();
  });

  it('una cuota que vence recién en 6 días todavía no avisa', () => {
    expect(noticeFor([pending('2026-12-16')], TODAY)).toBeNull();
  });

  it('una cuota que vence en 5 días avisa DUE_SOON (límite inclusivo)', () => {
    const notice = noticeFor([pending('2026-12-15')], TODAY);

    expect(notice?.type).toBe('DUE_SOON');
    expect(notice?.body).toContain('15/12/2026');
  });

  it('una cuota que vence en 3 días avisa DUE_SOON (como Sofía en el seed)', () => {
    expect(noticeFor([pending('2026-12-13')], TODAY)?.type).toBe('DUE_SOON');
  });

  it('una cuota que vence hoy avisa DUE_SOON, no deuda', () => {
    expect(noticeFor([pending('2026-12-10')], TODAY)?.type).toBe('DUE_SOON');
  });

  it('con varias cuotas por vencer, el aviso menciona la más próxima', () => {
    const notice = noticeFor([pending('2026-12-14'), pending('2026-12-12')], TODAY);

    expect(notice?.type).toBe('DUE_SOON');
    expect(notice?.body).toContain('12/12/2026');
  });

  it('una cuota vencida avisa DEBT_ONE', () => {
    expect(noticeFor([overdue('2026-12-01')], TODAY)?.type).toBe('DEBT_ONE');
  });

  it('una cuota PENDING con el vencimiento ya pasado cuenta como vencida', () => {
    expect(noticeFor([pending('2026-12-09')], TODAY)?.type).toBe('DEBT_ONE');
  });

  it('con una cuota vencida y otra por vencer gana la deuda', () => {
    expect(noticeFor([overdue('2026-12-01'), pending('2026-12-12')], TODAY)?.type).toBe('DEBT_ONE');
  });

  it('dos cuotas vencidas bloquean el acceso (ACCESS_BLOCKED)', () => {
    const notice = noticeFor([overdue('2026-11-10'), overdue('2026-12-01')], TODAY);

    expect(notice?.type).toBe('ACCESS_BLOCKED');
    expect(notice?.body).toContain('mesa de entrada');
  });

  it('tres cuotas vencidas también es ACCESS_BLOCKED', () => {
    const unpaid = [overdue('2026-10-10'), overdue('2026-11-10'), overdue('2026-12-01')];

    expect(noticeFor(unpaid, TODAY)?.type).toBe('ACCESS_BLOCKED');
  });

  it('una cuota vencida más una PENDING ya pasada suman dos y bloquean', () => {
    expect(noticeFor([overdue('2026-11-10'), pending('2026-12-05')], TODAY)?.type).toBe(
      'ACCESS_BLOCKED',
    );
  });

  it('el aviso depende del día de referencia: la misma cuota pasa de DUE_SOON a DEBT_ONE', () => {
    const unpaid = [pending('2026-12-12')];

    expect(noticeFor(unpaid, '2026-12-10')?.type).toBe('DUE_SOON');
    expect(noticeFor(unpaid, '2026-12-13')?.type).toBe('DEBT_ONE');
  });
});
