import { PayrollStatus, Prisma, type Role } from '@prisma/client';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../../../src/app.js';
import { signAccessToken } from '../../../../src/lib/jwt.js';
import { auditRepository } from '../../../../src/modules/audit/audit.repository.js';
import type { AdminPayrollEntity } from '../../../../src/modules/payroll/payroll.dto.js';
import { payrollRepository } from '../../../../src/modules/payroll/payroll.repository.js';

vi.mock('../../../../src/modules/payroll/payroll.repository.js', () => ({
  payrollRepository: {
    findActiveTrainersWithRates: vi.fn(),
    findByPeriod: vi.fn(),
    findById: vi.fn(),
    sumWorkedMinutes: vi.fn(),
    countActiveStudents: vi.fn(),
    upsertPendingPayroll: vi.fn(),
    markPaid: vi.fn(),
  },
}));

vi.mock('../../../../src/modules/audit/audit.repository.js', () => ({
  auditRepository: {
    create: vi.fn(),
  },
}));

const ADMIN_ID = '11111111-1111-4111-8111-111111111111';
const TRAINER_ID = '22222222-2222-4222-8222-222222222222';
const PAYROLL_ID = '33333333-3333-4333-8333-333333333333';

function bearer(role: Role = 'ADMIN', id = ADMIN_ID): string {
  return `Bearer ${signAccessToken({ id, role })}`;
}

function makePayroll(status: PayrollStatus = PayrollStatus.PENDING): AdminPayrollEntity {
  return {
    id: PAYROLL_ID,
    trainerId: TRAINER_ID,
    period: '2026-11',
    hoursWorked: new Prisma.Decimal(12),
    studentsCount: 3,
    hoursAmount: new Prisma.Decimal(60000),
    studentsAmount: new Prisma.Decimal(30000),
    total: new Prisma.Decimal(90000),
    status,
    paidAt: status === PayrollStatus.PAID ? new Date('2026-12-01T12:00:00.000Z') : null,
    trainer: {
      user: {
        id: TRAINER_ID,
        firstName: 'Laura',
        lastName: 'Gomez',
        email: 'laura.gomez@gymtonic.local',
      },
    },
  };
}

const app = createApp();

beforeEach(() => {
  vi.clearAllMocks();
});

describe('Auth y RBAC en /api/admin/payroll', () => {
  it('sin token responde 401', async () => {
    const res = await request(app).get('/api/admin/payroll');
    expect(res.status).toBe(401);
  });

  it.each(['MEMBER', 'TRAINER'] as const)('con rol %s responde 403', async (role) => {
    const res = await request(app)
      .get('/api/admin/payroll')
      .set('Authorization', bearer(role));
    expect(res.status).toBe(403);
  });
});

describe('GET /api/admin/payroll', () => {
  it('devuelve las nóminas del período indicado', async () => {
    vi.mocked(payrollRepository.findByPeriod).mockResolvedValue([makePayroll()]);

    const res = await request(app)
      .get('/api/admin/payroll?period=2026-11')
      .set('Authorization', bearer());

    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0]).toMatchObject({
      id: PAYROLL_ID,
      period: '2026-11',
      total: 90000,
      status: PayrollStatus.PENDING,
      trainer: { email: 'laura.gomez@gymtonic.local' },
    });
  });

  it('con período inválido responde 400', async () => {
    const res = await request(app)
      .get('/api/admin/payroll?period=noviembre')
      .set('Authorization', bearer());
    expect(res.status).toBe(400);
  });
});

describe('POST /api/admin/payroll/generate', () => {
  it('genera nóminas para el período y responde 201', async () => {
    vi.mocked(payrollRepository.findActiveTrainersWithRates).mockResolvedValue([
      {
        userId: TRAINER_ID,
        hourlyRate: new Prisma.Decimal(5000),
        perStudentRate: new Prisma.Decimal(10000),
      },
    ]);
    vi.mocked(payrollRepository.findByPeriod)
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([makePayroll()]);
    vi.mocked(payrollRepository.sumWorkedMinutes).mockResolvedValue(720);
    vi.mocked(payrollRepository.countActiveStudents).mockResolvedValue(3);
    vi.mocked(payrollRepository.upsertPendingPayroll).mockResolvedValue(makePayroll());

    const res = await request(app)
      .post('/api/admin/payroll/generate')
      .set('Authorization', bearer())
      .send({ period: '2026-11' });

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      period: '2026-11',
      generatedCount: 1,
      updatedCount: 0,
      skippedPaidCount: 0,
    });
    expect(auditRepository.create).toHaveBeenCalledTimes(1);
  });
});

describe('POST /api/admin/payroll/:id/pay', () => {
  it('con UUID inválido responde 400', async () => {
    const res = await request(app)
      .post('/api/admin/payroll/no-uuid/pay')
      .set('Authorization', bearer());
    expect(res.status).toBe(400);
  });

  it('paga la nómina PENDING y responde 200', async () => {
    vi.mocked(payrollRepository.findById).mockResolvedValue(makePayroll(PayrollStatus.PENDING));
    vi.mocked(payrollRepository.markPaid).mockResolvedValue(makePayroll(PayrollStatus.PAID));

    const res = await request(app)
      .post(`/api/admin/payroll/${PAYROLL_ID}/pay`)
      .set('Authorization', bearer());

    expect(res.status).toBe(200);
    expect(res.body.status).toBe(PayrollStatus.PAID);
  });

  it('pagar dos veces la misma nómina responde 409', async () => {
    vi.mocked(payrollRepository.findById).mockResolvedValue(makePayroll(PayrollStatus.PAID));

    const res = await request(app)
      .post(`/api/admin/payroll/${PAYROLL_ID}/pay`)
      .set('Authorization', bearer());

    expect(res.status).toBe(409);
    expect(payrollRepository.markPaid).not.toHaveBeenCalled();
  });
});
