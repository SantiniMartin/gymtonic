import { InvoiceStatus, Prisma, UserStatus, type Role } from '@prisma/client';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../../../src/app.js';
import { signAccessToken } from '../../../../src/lib/jwt.js';
import {
  billingRepository,
  type MemberWithBilling,
} from '../../../../src/modules/billing/billing.repository.js';

vi.mock('../../../../src/modules/billing/billing.repository.js', () => ({
  billingRepository: {
    findMembersWithBilling: vi.fn(),
    findMemberAccountById: vi.fn(),
  },
}));

const ADMIN_ID = '11111111-1111-4111-8111-111111111111';
const MEMBER_ID = '22222222-2222-4222-8222-222222222222';

function bearer(role: Role = 'ADMIN', id = ADMIN_ID): string {
  return `Bearer ${signAccessToken({ id, role })}`;
}

function makeMemberWithDebt(): MemberWithBilling {
  return {
    userId: MEMBER_ID,
    birthDate: null,
    trainerId: null,
    qrSecret: 'qr-1',
    onboardingCompleted: true,
    membershipStartDate: new Date('2026-09-01T00:00:00.000Z'),
    createdAt: new Date(),
    updatedAt: new Date(),
    user: {
      id: MEMBER_ID,
      firstName: 'Martin',
      lastName: 'Diaz',
      email: 'martin.diaz@gymtonic.local',
      phone: null,
      status: UserStatus.ACTIVE,
    },
    invoices: [
      {
        id: 'inv-1',
        memberId: MEMBER_ID,
        period: '2026-11',
        amount: new Prisma.Decimal(30000),
        dueDate: new Date('2026-11-10T00:00:00.000Z'),
        status: InvoiceStatus.OVERDUE,
        paidAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
        payments: [],
      },
    ],
  };
}

const app = createApp();

beforeEach(() => {
  vi.clearAllMocks();
});

describe('GET /api/admin/members/payments-status', () => {
  it('sin token responde 401', async () => {
    const res = await request(app).get('/api/admin/members/payments-status');
    expect(res.status).toBe(401);
  });

  it.each(['MEMBER', 'TRAINER'] as const)('con rol %s responde 403', async (role) => {
    const res = await request(app)
      .get('/api/admin/members/payments-status')
      .set('Authorization', bearer(role));
    expect(res.status).toBe(403);
  });

  it('con status inválido responde 400', async () => {
    const res = await request(app)
      .get('/api/admin/members/payments-status?status=INVALIDO')
      .set('Authorization', bearer());
    expect(res.status).toBe(400);
  });

  it('devuelve el listado filtrado y paginado de estado de pagos', async () => {
    vi.mocked(billingRepository.findMembersWithBilling).mockResolvedValue([makeMemberWithDebt()]);

    const res = await request(app)
      .get('/api/admin/members/payments-status?status=DEBT_ONE&search=martin&page=1')
      .set('Authorization', bearer());

    expect(res.status).toBe(200);
    expect(res.body.total).toBe(1);
    expect(res.body.items[0]).toMatchObject({
      memberId: MEMBER_ID,
      status: 'DEBT_ONE',
      overdueInvoicesCount: 1,
      overdueAmount: 30000,
      balance: 30000,
    });
    expect(billingRepository.findMembersWithBilling).toHaveBeenCalledWith('martin');
  });
});

describe('GET /api/admin/members/:id/account', () => {
  it('con UUID inválido responde 400', async () => {
    const res = await request(app)
      .get('/api/admin/members/no-uuid/account')
      .set('Authorization', bearer());
    expect(res.status).toBe(400);
  });

  it('si el alumno no existe responde 404', async () => {
    vi.mocked(billingRepository.findMemberAccountById).mockResolvedValue(null);

    const res = await request(app)
      .get(`/api/admin/members/${MEMBER_ID}/account`)
      .set('Authorization', bearer());
    expect(res.status).toBe(404);
  });

  it('devuelve el estado de cuenta completo del alumno', async () => {
    vi.mocked(billingRepository.findMemberAccountById).mockResolvedValue(makeMemberWithDebt());

    const res = await request(app)
      .get(`/api/admin/members/${MEMBER_ID}/account`)
      .set('Authorization', bearer());

    expect(res.status).toBe(200);
    expect(res.body.member.email).toBe('martin.diaz@gymtonic.local');
    expect(res.body.summary).toMatchObject({
      paymentStatus: 'DEBT_ONE',
      overdueInvoicesCount: 1,
      balance: 30000,
    });
    expect(res.body.invoices).toHaveLength(1);
    expect(res.body.payments).toEqual([]);
  });
});
