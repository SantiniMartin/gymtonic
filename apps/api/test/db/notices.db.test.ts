import { InvoiceStatus, NotificationChannel, NotificationType, UserStatus } from '@prisma/client';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { prisma } from '../../src/db/prisma.js';
import { notificationService } from '../../src/modules/notifications/notifications.service.js';
import { createAuthenticatedMember } from './helpers/auth.js';
import { disconnectDatabase, resetDatabase } from './helpers/db.js';
import { createInvoice, createMember, createNotification } from './helpers/factories.js';

const app = createApp();
const TZ = 'America/Argentina/Buenos_Aires';
const NOW = new Date('2026-12-10T12:00:00Z');

describe('Avisos y notificaciones contra PostgreSQL', () => {
  beforeEach(async () => {
    await resetDatabase();
  });

  afterAll(async () => {
    await disconnectDatabase();
  });

  it('runDailyNoticesJob genera DUE_SOON, DEBT_ONE y ACCESS_BLOCKED y omite al día/inactivos/eliminados', async () => {
    const dueSoon = await createMember();
    await createInvoice(dueSoon.user.id, {
      period: '2026-12',
      dueDate: new Date('2026-12-13T00:00:00Z'),
      status: InvoiceStatus.PENDING,
    });

    const debtOne = await createMember();
    await createInvoice(debtOne.user.id, {
      period: '2026-12',
      dueDate: new Date('2026-12-01T00:00:00Z'),
      status: InvoiceStatus.PENDING,
    });

    const blocked = await createMember();
    await createInvoice(blocked.user.id, {
      period: '2026-11',
      dueDate: new Date('2026-11-01T00:00:00Z'),
      status: InvoiceStatus.OVERDUE,
    });
    await createInvoice(blocked.user.id, {
      period: '2026-12',
      dueDate: new Date('2026-12-05T00:00:00Z'),
      status: InvoiceStatus.PENDING,
    });

    const paid = await createMember();
    await createInvoice(paid.user.id, {
      period: '2026-12',
      dueDate: new Date('2026-12-01T00:00:00Z'),
      status: InvoiceStatus.PAID,
      paidAt: new Date('2026-12-01T10:00:00Z'),
    });

    const farDue = await createMember();
    await createInvoice(farDue.user.id, {
      period: '2026-12',
      dueDate: new Date('2026-12-25T00:00:00Z'),
      status: InvoiceStatus.PENDING,
    });

    const inactive = await createMember({ status: UserStatus.INACTIVE });
    await createInvoice(inactive.user.id, {
      period: '2026-12',
      dueDate: new Date('2026-12-01T00:00:00Z'),
      status: InvoiceStatus.OVERDUE,
    });

    const deleted = await createMember({ deletedAt: new Date('2026-12-02T00:00:00Z') });
    await createInvoice(deleted.user.id, {
      period: '2026-12',
      dueDate: new Date('2026-12-01T00:00:00Z'),
      status: InvoiceStatus.OVERDUE,
    });

    const summary = await notificationService.runDailyNoticesJob(TZ, NOW);

    expect(summary).toEqual({
      date: '2026-12-10',
      period: '2026-12',
      members: 4,
      notices: 3,
      created: 3,
    });

    const saved = await prisma.notification.findMany({ orderBy: { createdAt: 'asc' } });
    expect(saved).toHaveLength(3);

    const byUser = new Map(saved.map((n) => [n.userId, n]));
    expect(byUser.get(dueSoon.user.id)?.type).toBe(NotificationType.DUE_SOON);
    expect(byUser.get(dueSoon.user.id)?.dedupeKey).toBe('DUE_SOON:2026-12');
    expect(byUser.get(debtOne.user.id)?.type).toBe(NotificationType.DEBT_ONE);
    expect(byUser.get(debtOne.user.id)?.dedupeKey).toBe('DEBT_ONE:2026-12');
    expect(byUser.get(blocked.user.id)?.type).toBe(NotificationType.ACCESS_BLOCKED);
    expect(byUser.get(blocked.user.id)?.dedupeKey).toBe('ACCESS_BLOCKED:2026-12');
    expect(byUser.has(paid.user.id)).toBe(false);
    expect(byUser.has(farDue.user.id)).toBe(false);
    expect(byUser.has(inactive.user.id)).toBe(false);
    expect(byUser.has(deleted.user.id)).toBe(false);
  });

  it('no duplica avisos al ejecutar runDailyNoticesJob dos veces en el mismo mes', async () => {
    const member = await createMember();
    await createInvoice(member.user.id, {
      period: '2026-12',
      dueDate: new Date('2026-12-03T00:00:00Z'),
      status: InvoiceStatus.PENDING,
    });

    const first = await notificationService.runDailyNoticesJob(TZ, NOW);
    const second = await notificationService.runDailyNoticesJob(TZ, NOW);

    expect(first.created).toBe(1);
    expect(second.notices).toBe(1);
    expect(second.created).toBe(0);

    const total = await prisma.notification.count({
      where: { userId: member.user.id, channel: NotificationChannel.IN_APP },
    });
    expect(total).toBe(1);
  });

  it('lista, filtra no leídas, marca como leídas y aísla notificaciones por usuario', async () => {
    const memberA = await createAuthenticatedMember();
    const memberB = await createAuthenticatedMember();

    const n1 = await createNotification(memberA.user.id, { title: 'Aviso 1' });
    await createNotification(memberA.user.id, { title: 'Aviso 2' });
    const other = await createNotification(memberB.user.id, { title: 'Ajeno' });

    const listAll = await request(app)
      .get('/api/notifications')
      .set('Authorization', memberA.authHeader);
    expect(listAll.status).toBe(200);
    expect(listAll.body).toHaveLength(2);

    const crossRead = await request(app)
      .patch(`/api/notifications/${other.id}/read`)
      .set('Authorization', memberA.authHeader);
    expect(crossRead.status).toBe(404);

    const otherAfter = await prisma.notification.findUnique({ where: { id: other.id } });
    expect(otherAfter?.readAt).toBeNull();

    const readOne = await request(app)
      .patch(`/api/notifications/${n1.id}/read`)
      .set('Authorization', memberA.authHeader);
    expect(readOne.status).toBe(200);
    expect(readOne.body.readAt).toEqual(expect.any(String));

    const unreadOnly = await request(app)
      .get('/api/notifications?unread=true')
      .set('Authorization', memberA.authHeader);
    expect(unreadOnly.status).toBe(200);
    expect(unreadOnly.body).toHaveLength(1);

    const readAll = await request(app)
      .patch('/api/notifications/read-all')
      .set('Authorization', memberA.authHeader);
    expect(readAll.status).toBe(200);
    expect(readAll.body.updated).toBe(1);

    const unreadAfterAll = await request(app)
      .get('/api/notifications?unread=true')
      .set('Authorization', memberA.authHeader);
    expect(unreadAfterAll.body).toHaveLength(0);
  });
});
