import { describe, expect, it } from 'vitest';
import {
  formatRelative,
  notificationTarget,
  unreadCount,
  unreadLabel,
  type AppNotification,
} from '@/lib/notifications';

const n = (readAt: string | null): AppNotification => ({
  id: String(Math.random()),
  type: 'DUE_SOON',
  title: 't',
  body: 'b',
  readAt,
  createdAt: '2026-12-01T10:00:00.000Z',
});

describe('notifications', () => {
  it('cuenta solo las no leídas', () => {
    expect(unreadCount([n(null), n('2026-12-02T00:00:00Z'), n(null)])).toBe(2);
    expect(unreadCount([])).toBe(0);
  });

  it('unreadLabel', () => {
    expect(unreadLabel(0)).toBe('Avisos');
    expect(unreadLabel(1)).toBe('1 aviso');
    expect(unreadLabel(2)).toBe('2 avisos');
  });

  it('lleva cada tipo a su recurso', () => {
    expect(notificationTarget('DUE_SOON', 'MEMBER').href).toBe('/member/invoices');
    expect(notificationTarget('DEBT_ONE', 'MEMBER').href).toBe('/member/invoices');
    expect(notificationTarget('ACCESS_BLOCKED', 'MEMBER').href).toBe('/member/invoices');
    expect(notificationTarget('PAYMENT_CONFIRMED', 'MEMBER').href).toBe('/member/invoices');
    expect(notificationTarget('ROUTINE_ASSIGNED', 'MEMBER').href).toBe('/member/routines');
    expect(notificationTarget('PAYROLL_PAID', 'TRAINER').href).toBe('/trainer/salary');
    expect(notificationTarget('PAYROLL_PAID', 'ADMIN').href).toBe('/admin/payroll');
  });

  it('formatRelative', () => {
    const now = new Date('2026-12-11T12:00:00Z').getTime();
    expect(formatRelative('2026-12-11T11:59:50Z', now)).toBe('ahora');
    expect(formatRelative('2026-12-11T11:30:00Z', now)).toBe('hace 30 min');
    expect(formatRelative('2026-12-11T09:00:00Z', now)).toBe('hace 3 h');
    expect(formatRelative('2026-12-10T11:00:00Z', now)).toBe('ayer');
    expect(formatRelative('2026-12-08T11:00:00Z', now)).toBe('hace 3 días');
  });
});
