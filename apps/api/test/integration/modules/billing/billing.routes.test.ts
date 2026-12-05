import { InvoiceStatus, Prisma, type Role } from '@prisma/client';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../../../src/app.js';
import { signAccessToken } from '../../../../src/lib/jwt.js';
import { auditRepository } from '../../../../src/modules/audit/audit.repository.js';
import { billingRepository } from '../../../../src/modules/billing/billing.repository.js';
import { memberRepository } from '../../../../src/modules/members/members.repository.js';

vi.mock('../../../../src/modules/billing/billing.repository.js', () => ({
  billingRepository: {
    findCurrentPrice: vi.fn(),
    findEligibleMembers: vi.fn(),
    createInvoicesIdempotent: vi.fn(),
    markOverdueInvoices: vi.fn(),
    findInvoicesByMember: vi.fn(),
  },
}));

vi.mock('../../../../src/modules/audit/audit.repository.js', () => ({
  auditRepository: {
    create: vi.fn(),
  },
}));

vi.mock('../../../../src/modules/members/members.repository.js', () => ({
  memberRepository: {
    findOnboardingStatus: vi.fn(),
  },
}));

const ADMIN_ID = '11111111-1111-4111-8111-111111111111';
const MEMBER_ID = '22222222-2222-4222-8222-222222222222';

function bearer(role: Role, id = role === 'ADMIN' ? ADMIN_ID : MEMBER_ID): string {
  return `Bearer ${signAccessToken({ id, role })}`;
}

const app = createApp();

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(memberRepository.findOnboardingStatus).mockResolvedValue({
    onboardingCompleted: true,
  });
});

describe('POST /api/admin/billing/jobs/run', () => {
  it('sin token responde 401', async () => {
    const res = await request(app).post('/api/admin/billing/jobs/run');
    expect(res.status).toBe(401);
  });

  it.each(['MEMBER', 'TRAINER'] as const)('con rol %s responde 403', async (role) => {
    const res = await request(app)
      .post('/api/admin/billing/jobs/run')
      .set('Authorization', bearer(role));
    expect(res.status).toBe(403);
  });

  it('con fecha inválida responde 400', async () => {
    const res = await request(app)
      .post('/api/admin/billing/jobs/run')
      .set('Authorization', bearer('ADMIN'))
      .send({ date: 'ayer' });

    expect(res.status).toBe(400);
    expect(billingRepository.findCurrentPrice).not.toHaveBeenCalled();
  });

  it('sin precio vigente responde 409', async () => {
    vi.mocked(billingRepository.findCurrentPrice).mockResolvedValue(null);

    const res = await request(app)
      .post('/api/admin/billing/jobs/run')
      .set('Authorization', bearer('ADMIN'))
      .send({ date: '2026-12-10' });

    expect(res.status).toBe(409);
  });

  it('ejecuta el job y devuelve el resumen con auditoría', async () => {
    vi.mocked(billingRepository.findCurrentPrice).mockResolvedValue({
      id: 'price-1',
      amount: new Prisma.Decimal(30000),
      validFrom: new Date('2026-11-01T00:00:00.000Z'),
      createdById: ADMIN_ID,
      createdAt: new Date(),
    });
    vi.mocked(billingRepository.findEligibleMembers).mockResolvedValue([
      { userId: MEMBER_ID, membershipStartDate: new Date('2026-10-15T00:00:00.000Z') },
    ]);
    vi.mocked(billingRepository.createInvoicesIdempotent).mockResolvedValue(1);
    vi.mocked(billingRepository.markOverdueInvoices).mockResolvedValue(2);

    const res = await request(app)
      .post('/api/admin/billing/jobs/run')
      .set('Authorization', bearer('ADMIN'))
      .send({ date: '2026-12-10' });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      period: '2026-12',
      referenceDate: '2026-12-10',
      priceAmount: 30000,
      createdCount: 1,
      skippedCount: 0,
      markedOverdueCount: 2,
    });
    expect(auditRepository.create).toHaveBeenCalledTimes(1);
  });
});

describe('GET /api/me/invoices', () => {
  it('sin token responde 401', async () => {
    const res = await request(app).get('/api/me/invoices');
    expect(res.status).toBe(401);
  });

  it.each(['ADMIN', 'TRAINER'] as const)('con rol %s responde 403', async (role) => {
    const res = await request(app)
      .get('/api/me/invoices')
      .set('Authorization', bearer(role));
    expect(res.status).toBe(403);
  });

  it('si el alumno no completó onboarding responde 403', async () => {
    vi.mocked(memberRepository.findOnboardingStatus).mockResolvedValue({
      onboardingCompleted: false,
    });

    const res = await request(app)
      .get('/api/me/invoices')
      .set('Authorization', bearer('MEMBER'));
    expect(res.status).toBe(403);
  });

  it('devuelve las cuotas del alumno autenticado', async () => {
    vi.mocked(billingRepository.findInvoicesByMember).mockResolvedValue([
      {
        id: 'inv-1',
        memberId: MEMBER_ID,
        period: '2026-12',
        amount: new Prisma.Decimal(30000),
        dueDate: new Date('2026-12-15T00:00:00.000Z'),
        status: InvoiceStatus.PENDING,
        paidAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    ]);

    const res = await request(app)
      .get('/api/me/invoices')
      .set('Authorization', bearer('MEMBER'));

    expect(res.status).toBe(200);
    expect(res.body).toEqual([
      {
        id: 'inv-1',
        period: '2026-12',
        amount: 30000,
        dueDate: '2026-12-15',
        status: InvoiceStatus.PENDING,
        paidAt: null,
      },
    ]);
    expect(billingRepository.findInvoicesByMember).toHaveBeenCalledWith(MEMBER_ID);
  });
});
