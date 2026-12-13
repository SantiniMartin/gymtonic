import { InvoiceStatus, NotificationType, PayrollStatus, UserStatus } from '@prisma/client';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { prisma } from '../../src/db/prisma.js';
import { createAuthenticatedAdmin, createAuthenticatedTrainer } from './helpers/auth.js';
import { disconnectDatabase, resetDatabase } from './helpers/db.js';
import { createInvoice, createMember, createShift } from './helpers/factories.js';

const app = createApp();

function previousPeriodBounds() {
  const now = new Date();
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
  const nextMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const twoMonthsAgo = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 2, 10));
  const period = start.toISOString().slice(0, 7);
  return { period, start, nextMonth, twoMonthsAgo };
}

describe('Salario y nómina de entrenadores contra PostgreSQL', () => {
  beforeEach(async () => {
    await resetDatabase();
  });

  afterAll(async () => {
    await disconnectDatabase();
  });

  it('calcula salario sumando solo turnos cerrados del período y alumnos activos sin deuda vencida', async () => {
    const { period, start, nextMonth, twoMonthsAgo } = previousPeriodBounds();
    const trainer = await createAuthenticatedTrainer({ hourlyRate: 1000, perStudentRate: 500 });

    // 2 turnos cerrados en el período: 150 + 90 = 240 min (4 horas)
    await createShift(trainer.user.id, {
      checkIn: new Date(start.getTime() + 2 * 86400_000),
      checkOut: new Date(start.getTime() + 2 * 86400_000 + 150 * 60_000),
    });
    await createShift(trainer.user.id, {
      checkIn: new Date(start.getTime() + 5 * 86400_000),
      checkOut: new Date(start.getTime() + 5 * 86400_000 + 90 * 60_000),
    });
    // Turno abierto en el período (ignorado) y turno cerrado de otro mes (ignorado)
    await createShift(trainer.user.id, {
      checkIn: new Date(start.getTime() + 8 * 86400_000),
      checkOut: null,
    });
    await createShift(trainer.user.id, {
      checkIn: twoMonthsAgo,
      checkOut: new Date(twoMonthsAgo.getTime() + 120 * 60_000),
    });

    // Alumno activo 1 (cuota pagada en el período) → cuenta
    const activePaid = await createMember({
      trainerId: trainer.user.id,
      membershipStartDate: start,
    });
    await createInvoice(activePaid.user.id, {
      period,
      dueDate: new Date(start.getTime() + 10 * 86400_000),
      status: InvoiceStatus.PAID,
      paidAt: start,
    });

    // Alumno activo 2 (sin deuda vencida) → cuenta
    await createMember({
      trainerId: trainer.user.id,
      membershipStartDate: start,
    });

    // Alumno eliminado → excluido
    await createMember({
      trainerId: trainer.user.id,
      membershipStartDate: start,
      deletedAt: new Date(),
    });

    // Alumno moroso con cuota vencida en el período → excluido
    const moroso = await createMember({
      trainerId: trainer.user.id,
      membershipStartDate: start,
    });
    await createInvoice(moroso.user.id, {
      period,
      dueDate: new Date(start.getTime() + 10 * 86400_000),
      status: InvoiceStatus.PENDING,
    });

    // Alumno ingresado después de terminar el período → excluido
    await createMember({
      trainerId: trainer.user.id,
      membershipStartDate: nextMonth,
    });

    const res = await request(app)
      .get(`/api/trainer/salary?period=${period}`)
      .set('Authorization', trainer.authHeader);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      period,
      hoursWorked: 4,
      hourlyRate: 1000,
      hoursAmount: 4000,
      studentsCount: 2,
      perStudentRate: 500,
      studentsAmount: 1000,
      total: 5000,
    });
  });

  it('genera, recalcula PENDING, paga atómicamente (PAID + notificación + auditoría) y protege contra doble pago', async () => {
    const { period, start } = previousPeriodBounds();
    const admin = await createAuthenticatedAdmin();
    const trainer = await createAuthenticatedTrainer({ hourlyRate: 1000, perStudentRate: 500 });
    await createAuthenticatedTrainer({ status: UserStatus.INACTIVE });

    await createShift(trainer.user.id, {
      checkIn: new Date(start.getTime() + 3 * 86400_000),
      checkOut: new Date(start.getTime() + 3 * 86400_000 + 120 * 60_000),
    });
    await createMember({ trainerId: trainer.user.id, membershipStartDate: start });

    const gen1 = await request(app)
      .post('/api/admin/payroll/generate')
      .set('Authorization', admin.authHeader)
      .send({ period });

    expect(gen1.status).toBe(201);
    expect(gen1.body.generatedCount).toBe(1);
    expect(gen1.body.updatedCount).toBe(0);
    expect(gen1.body.skippedPaidCount).toBe(0);
    expect(gen1.body.items).toHaveLength(1);
    expect(gen1.body.items[0]).toMatchObject({
      period,
      status: PayrollStatus.PENDING,
      total: 2500,
      trainer: { id: trainer.user.id },
    });

    const payrollId = gen1.body.items[0].id as string;

    // Agregar otro turno de 60 min y regenerar → actualiza la nómina PENDING
    await createShift(trainer.user.id, {
      checkIn: new Date(start.getTime() + 6 * 86400_000),
      checkOut: new Date(start.getTime() + 6 * 86400_000 + 60 * 60_000),
    });

    const gen2 = await request(app)
      .post('/api/admin/payroll/generate')
      .set('Authorization', admin.authHeader)
      .send({ period });

    expect(gen2.status).toBe(201);
    expect(gen2.body.generatedCount).toBe(0);
    expect(gen2.body.updatedCount).toBe(1);
    expect(gen2.body.items[0].total).toBe(3500);

    const historyRes = await request(app)
      .get('/api/trainer/payrolls')
      .set('Authorization', trainer.authHeader);
    expect(historyRes.status).toBe(200);
    expect(historyRes.body).toHaveLength(1);
    expect(historyRes.body[0].total).toBe(3500);

    // Pagar la nómina → PAID + notificación + AuditLog
    const payRes = await request(app)
      .post(`/api/admin/payroll/${payrollId}/pay`)
      .set('Authorization', admin.authHeader);

    expect(payRes.status).toBe(200);
    expect(payRes.body.status).toBe(PayrollStatus.PAID);
    expect(payRes.body.paidAt).toEqual(expect.any(String));

    const notif = await prisma.notification.findFirst({
      where: { userId: trainer.user.id, type: NotificationType.PAYROLL_PAID },
    });
    expect(notif).not.toBeNull();

    const audit = await prisma.auditLog.findFirst({
      where: { action: 'PAYROLL_PAID', entityId: payrollId },
    });
    expect(audit).not.toBeNull();

    // Pagar dos veces → 409
    const doublePay = await request(app)
      .post(`/api/admin/payroll/${payrollId}/pay`)
      .set('Authorization', admin.authHeader);
    expect(doublePay.status).toBe(409);

    // Regenerar luego de pagada → la saltea sin recalcular
    await createShift(trainer.user.id, {
      checkIn: new Date(start.getTime() + 12 * 86400_000),
      checkOut: new Date(start.getTime() + 12 * 86400_000 + 180 * 60_000),
    });
    const gen3 = await request(app)
      .post('/api/admin/payroll/generate')
      .set('Authorization', admin.authHeader)
      .send({ period });

    expect(gen3.body.skippedPaidCount).toBe(1);
    expect(gen3.body.updatedCount).toBe(0);
    expect(gen3.body.items[0].total).toBe(3500);
  });
});
