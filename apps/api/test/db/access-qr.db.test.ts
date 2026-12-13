import { AccessResult, InvoiceStatus, UserStatus } from '@prisma/client';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { prisma } from '../../src/db/prisma.js';
import { createAuthenticatedMember, createTokensByRole } from './helpers/auth.js';
import { disconnectDatabase, resetDatabase } from './helpers/db.js';
import { createInvoice } from './helpers/factories.js';

const app = createApp();

function daysFromTodayUtc(days: number): Date {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + days));
}

describe('Acceso por QR contra PostgreSQL', () => {
  beforeEach(async () => {
    await resetDatabase();
  });

  afterAll(async () => {
    await disconnectDatabase();
  });

  it('permite ingreso (ALLOWED) al alumno al día y persiste el AccessLog', async () => {
    const { admin, member } = await createTokensByRole();
    await createInvoice(member.user.id, {
      dueDate: daysFromTodayUtc(20),
      status: InvoiceStatus.PENDING,
    });

    const qrRes = await request(app).get('/api/me/qr').set('Authorization', member.authHeader);
    expect(qrRes.status).toBe(200);
    expect(qrRes.body.token).toEqual(expect.any(String));

    const scanRes = await request(app)
      .post('/api/access/scan')
      .set('Authorization', admin.authHeader)
      .send({ token: qrRes.body.token });

    expect(scanRes.status).toBe(200);
    expect(scanRes.body).toMatchObject({
      result: AccessResult.ALLOWED,
      reason: 'Al día',
      warning: null,
      unpaidInvoices: 0,
      duplicate: false,
      member: { id: member.user.id },
    });

    const logs = await prisma.accessLog.findMany({ where: { memberId: member.user.id } });
    expect(logs).toHaveLength(1);
    expect(logs[0]!.result).toBe(AccessResult.ALLOWED);
    expect(logs[0]!.unpaidInvoices).toBe(0);
  });

  it('avisa vencimiento próximo (ALLOWED + warning) dentro de DUE_SOON_NOTICE_DAYS', async () => {
    const { admin, member } = await createTokensByRole();
    await createInvoice(member.user.id, {
      dueDate: daysFromTodayUtc(2),
      status: InvoiceStatus.PENDING,
    });

    const qrRes = await request(app).get('/api/me/qr').set('Authorization', member.authHeader);
    const scanRes = await request(app)
      .post('/api/access/scan')
      .set('Authorization', admin.authHeader)
      .send({ token: qrRes.body.token });

    expect(scanRes.status).toBe(200);
    expect(scanRes.body.result).toBe(AccessResult.ALLOWED);
    expect(scanRes.body.warning).toMatch(/vence el/);
    expect(scanRes.body.unpaidInvoices).toBe(0);
  });

  it('marca WARNED con 1 cuota vencida y DENIED con 2 o más cuotas vencidas', async () => {
    const { admin, member } = await createTokensByRole();
    await createInvoice(member.user.id, {
      period: '2026-01',
      dueDate: daysFromTodayUtc(-3),
      status: InvoiceStatus.PENDING,
    });

    const qrRes = await request(app).get('/api/me/qr').set('Authorization', member.authHeader);

    const warnedRes = await request(app)
      .post('/api/access/scan')
      .set('Authorization', admin.authHeader)
      .send({ token: qrRes.body.token });

    expect(warnedRes.status).toBe(200);
    expect(warnedRes.body.result).toBe(AccessResult.WARNED);
    expect(warnedRes.body.unpaidInvoices).toBe(1);

    await createInvoice(member.user.id, {
      period: '2025-12',
      dueDate: daysFromTodayUtc(-35),
      status: InvoiceStatus.OVERDUE,
    });

    const deniedRes = await request(app)
      .post('/api/access/scan')
      .set('Authorization', admin.authHeader)
      .send({ token: qrRes.body.token });

    expect(deniedRes.status).toBe(200);
    expect(deniedRes.body.result).toBe(AccessResult.DENIED);
    expect(deniedRes.body.unpaidInvoices).toBe(2);

    const logs = await prisma.accessLog.findMany({
      where: { memberId: member.user.id },
      orderBy: { scannedAt: 'asc' },
    });
    expect(logs).toHaveLength(2);
    expect(logs.map((l) => l.result)).toEqual([AccessResult.WARNED, AccessResult.DENIED]);
  });

  it('niega el ingreso (DENIED) si el alumno está INACTIVE aunque no tenga deuda', async () => {
    const { admin } = await createTokensByRole();
    const inactive = await createAuthenticatedMember({ status: UserStatus.INACTIVE });

    const qrRes = await request(app).get('/api/me/qr').set('Authorization', inactive.authHeader);
    const scanRes = await request(app)
      .post('/api/access/scan')
      .set('Authorization', admin.authHeader)
      .send({ token: qrRes.body.token });

    expect(scanRes.status).toBe(200);
    expect(scanRes.body.result).toBe(AccessResult.DENIED);
    expect(scanRes.body.reason).toContain('Usuario inactivo');
  });

  it('deduplica doble escaneo consecutivo con igual resultado sin crear una segunda fila', async () => {
    const { admin, member } = await createTokensByRole();
    const qrRes = await request(app).get('/api/me/qr').set('Authorization', member.authHeader);

    const first = await request(app)
      .post('/api/access/scan')
      .set('Authorization', admin.authHeader)
      .send({ token: qrRes.body.token });
    const second = await request(app)
      .post('/api/access/scan')
      .set('Authorization', admin.authHeader)
      .send({ token: qrRes.body.token });

    expect(first.status).toBe(200);
    expect(first.body.duplicate).toBe(false);
    expect(second.status).toBe(200);
    expect(second.body.duplicate).toBe(true);
    expect(second.body.id).toBe(first.body.id);

    const count = await prisma.accessLog.count({ where: { memberId: member.user.id } });
    expect(count).toBe(1);
  });

  it('al rotar el secreto QR invalida el token previo, audita y permite el nuevo QR', async () => {
    const { admin, member } = await createTokensByRole();
    const oldQr = await request(app).get('/api/me/qr').set('Authorization', member.authHeader);

    const rotateRes = await request(app)
      .post(`/api/admin/members/${member.user.id}/qr/rotate`)
      .set('Authorization', admin.authHeader);
    expect(rotateRes.status).toBeGreaterThanOrEqual(200);
    expect(rotateRes.status).toBeLessThan(300);

    const oldScan = await request(app)
      .post('/api/access/scan')
      .set('Authorization', admin.authHeader)
      .send({ token: oldQr.body.token });
    expect(oldScan.status).toBe(401);

    const audit = await prisma.auditLog.findFirst({ where: { entityId: member.user.id } });
    expect(audit).not.toBeNull();

    const newQr = await request(app).get('/api/me/qr').set('Authorization', member.authHeader);
    const newScan = await request(app)
      .post('/api/access/scan')
      .set('Authorization', admin.authHeader)
      .send({ token: newQr.body.token });
    expect(newScan.status).toBe(200);
    expect(newScan.body.result).toBe(AccessResult.ALLOWED);
  });

  it('GET /api/admin/access-logs lista y filtra los ingresos persistidos en DB', async () => {
    const { admin, member } = await createTokensByRole();
    const moroso = await createAuthenticatedMember();
    await createInvoice(moroso.user.id, {
      period: '2026-01',
      dueDate: daysFromTodayUtc(-40),
      status: InvoiceStatus.OVERDUE,
    });
    await createInvoice(moroso.user.id, {
      period: '2026-02',
      dueDate: daysFromTodayUtc(-5),
      status: InvoiceStatus.PENDING,
    });

    const qrOk = await request(app).get('/api/me/qr').set('Authorization', member.authHeader);
    const qrDenied = await request(app).get('/api/me/qr').set('Authorization', moroso.authHeader);

    await request(app)
      .post('/api/access/scan')
      .set('Authorization', admin.authHeader)
      .send({ token: qrOk.body.token });
    await request(app)
      .post('/api/access/scan')
      .set('Authorization', admin.authHeader)
      .send({ token: qrDenied.body.token });

    const listRes = await request(app)
      .get(`/api/admin/access-logs?result=DENIED&memberId=${moroso.user.id}`)
      .set('Authorization', admin.authHeader);

    expect(listRes.status).toBe(200);
    expect(listRes.body.total).toBe(1);
    expect(listRes.body.items).toHaveLength(1);
    expect(listRes.body.items[0]).toMatchObject({
      result: AccessResult.DENIED,
      unpaidInvoices: 2,
      member: { id: moroso.user.id },
    });
  });
});
