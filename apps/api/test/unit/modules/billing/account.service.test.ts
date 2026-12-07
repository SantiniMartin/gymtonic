import { InvoiceStatus, PaymentMethod, PaymentStatus, Prisma, UserStatus } from '@prisma/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ListMembersPaymentStatusQueryDto } from '../../../../src/modules/billing/billing.dto.js';
import {
  billingRepository,
  type MemberWithBilling,
} from '../../../../src/modules/billing/billing.repository.js';
import {
  billingService,
  computeMemberPaymentSummary,
} from '../../../../src/modules/billing/billing.service.js';

vi.mock('../../../../src/modules/billing/billing.repository.js', () => ({
  billingRepository: {
    findMembersWithBilling: vi.fn(),
    findMemberAccountById: vi.fn(),
  },
}));

const TODAY = new Date('2026-12-05T12:00:00.000Z');

function makeInvoice(opts: {
  id: string;
  period: string;
  dueDate: string;
  status: InvoiceStatus;
  amount?: number;
  paidAt?: string | null;
}) {
  const amount = new Prisma.Decimal(opts.amount ?? 30000);
  return {
    id: opts.id,
    memberId: 'mem-1',
    period: opts.period,
    amount,
    dueDate: new Date(`${opts.dueDate}T00:00:00.000Z`),
    status: opts.status,
    paidAt: opts.paidAt ? new Date(opts.paidAt) : null,
    createdAt: new Date('2026-11-01T00:00:00.000Z'),
    updatedAt: new Date('2026-11-01T00:00:00.000Z'),
    payments:
      opts.status === InvoiceStatus.PAID
        ? [
            {
              id: `pay-${opts.id}`,
              invoiceId: opts.id,
              method: PaymentMethod.CASH,
              status: PaymentStatus.APPROVED,
              amount,
              externalId: null,
              rawPayload: null,
              registeredById: 'admin-1',
              createdAt: new Date(opts.paidAt ?? '2026-11-05T12:00:00.000Z'),
              updatedAt: new Date(opts.paidAt ?? '2026-11-05T12:00:00.000Z'),
            },
          ]
        : [],
  };
}

function makeMember(
  id: string,
  firstName: string,
  lastName: string,
  invoices: MemberWithBilling['invoices'],
): MemberWithBilling {
  return {
    userId: id,
    birthDate: null,
    trainerId: null,
    qrSecret: `qr-${id}`,
    onboardingCompleted: true,
    membershipStartDate: new Date('2026-09-01T00:00:00.000Z'),
    createdAt: new Date(),
    updatedAt: new Date(),
    user: {
      id,
      firstName,
      lastName,
      email: `${firstName.toLowerCase()}@gymtonic.local`,
      phone: null,
      status: UserStatus.ACTIVE,
    },
    invoices,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('computeMemberPaymentSummary', () => {
  it('clasifica UP_TO_DATE cuando está al día y vence en más de 5 días', () => {
    const summary = computeMemberPaymentSummary(
      [
        makeInvoice({
          id: 'i1',
          period: '2026-11',
          dueDate: '2026-11-20',
          status: InvoiceStatus.PAID,
          paidAt: '2026-11-18T10:00:00.000Z',
        }),
        makeInvoice({
          id: 'i2',
          period: '2026-12',
          dueDate: '2026-12-20',
          status: InvoiceStatus.PENDING,
        }),
      ],
      TODAY,
    );

    expect(summary).toEqual({
      paymentStatus: 'UP_TO_DATE',
      overdueInvoicesCount: 0,
      overdueAmount: 0,
      pendingAmount: 30000,
      totalPaidAmount: 30000,
      balance: 30000,
      lastPaymentAt: '2026-11-18T10:00:00.000Z',
      lastPaymentAmount: 30000,
      nextDueDate: '2026-12-20',
    });
  });

  it('clasifica DUE_SOON cuando la próxima cuota vence en <= 5 días', () => {
    const summary = computeMemberPaymentSummary(
      [
        makeInvoice({
          id: 'i1',
          period: '2026-12',
          dueDate: '2026-12-08',
          status: InvoiceStatus.PENDING,
        }),
      ],
      TODAY,
    );

    expect(summary.paymentStatus).toBe('DUE_SOON');
    expect(summary.nextDueDate).toBe('2026-12-08');
  });

  it('clasifica DEBT_ONE con 1 cuota vencida', () => {
    const summary = computeMemberPaymentSummary(
      [
        makeInvoice({
          id: 'i1',
          period: '2026-11',
          dueDate: '2026-11-25',
          status: InvoiceStatus.OVERDUE,
        }),
      ],
      TODAY,
    );

    expect(summary.paymentStatus).toBe('DEBT_ONE');
    expect(summary.overdueInvoicesCount).toBe(1);
    expect(summary.overdueAmount).toBe(30000);
    expect(summary.balance).toBe(30000);
  });

  it('clasifica DEBT_TWO_OR_MORE con 2 o más cuotas vencidas', () => {
    const summary = computeMemberPaymentSummary(
      [
        makeInvoice({
          id: 'i1',
          period: '2026-10',
          dueDate: '2026-10-20',
          status: InvoiceStatus.OVERDUE,
        }),
        makeInvoice({
          id: 'i2',
          period: '2026-11',
          dueDate: '2026-11-20',
          status: InvoiceStatus.OVERDUE,
        }),
      ],
      TODAY,
    );

    expect(summary.paymentStatus).toBe('DEBT_TWO_OR_MORE');
    expect(summary.overdueInvoicesCount).toBe(2);
    expect(summary.overdueAmount).toBe(60000);
  });
});

describe('BillingService.listMembersPaymentStatus y getMemberAccount', () => {
  it('ordena por severidad y filtra por status', async () => {
    const juan = makeMember('u1', 'Juan', 'Perez', []);
    const carla = makeMember('u2', 'Carla', 'Fernandez', [
      makeInvoice({
        id: 'c1',
        period: '2026-10',
        dueDate: '2026-10-10',
        status: InvoiceStatus.OVERDUE,
      }),
      makeInvoice({
        id: 'c2',
        period: '2026-11',
        dueDate: '2026-11-10',
        status: InvoiceStatus.OVERDUE,
      }),
    ]);
    const sofia = makeMember('u3', 'Sofia', 'Lopez', [
      makeInvoice({
        id: 's1',
        period: '2026-12',
        dueDate: '2026-12-08',
        status: InvoiceStatus.PENDING,
      }),
    ]);

    vi.mocked(billingRepository.findMembersWithBilling).mockResolvedValue([juan, carla, sofia]);

    const all = await billingService.listMembersPaymentStatus(
      ListMembersPaymentStatusQueryDto.fromQuery({}),
      TODAY,
    );
    expect(all.items.map((i) => i.status)).toEqual(['DEBT_TWO_OR_MORE', 'DUE_SOON', 'UP_TO_DATE']);
    expect(all.total).toBe(3);

    const onlyDebt = await billingService.listMembersPaymentStatus(
      ListMembersPaymentStatusQueryDto.fromQuery({ status: 'DEBT_TWO_OR_MORE' }),
      TODAY,
    );
    expect(onlyDebt.total).toBe(1);
    expect(onlyDebt.items[0].memberId).toBe('u2');
  });

  it('getMemberAccount lanza 404 si el alumno no existe', async () => {
    vi.mocked(billingRepository.findMemberAccountById).mockResolvedValue(null);

    await expect(billingService.getMemberAccount('no-existe', TODAY)).rejects.toMatchObject({
      status: 404,
    });
  });

  it('getMemberAccount devuelve datos del alumno, resumen, cuotas y pagos', async () => {
    const member = makeMember('u1', 'Juan', 'Perez', [
      makeInvoice({
        id: 'i1',
        period: '2026-11',
        dueDate: '2026-11-20',
        status: InvoiceStatus.PAID,
        paidAt: '2026-11-18T10:00:00.000Z',
      }),
      makeInvoice({
        id: 'i2',
        period: '2026-12',
        dueDate: '2026-12-20',
        status: InvoiceStatus.PENDING,
      }),
    ]);
    vi.mocked(billingRepository.findMemberAccountById).mockResolvedValue(member);

    const account = await billingService.getMemberAccount('u1', TODAY);

    expect(account.member.email).toBe('juan@gymtonic.local');
    expect(account.summary.paymentStatus).toBe('UP_TO_DATE');
    expect(account.summary.balance).toBe(30000);
    expect(account.invoices).toHaveLength(2);
    expect(account.payments).toHaveLength(1);
    expect(account.payments[0].amount).toBe(30000);
  });
});
