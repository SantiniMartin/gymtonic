import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import AdminPaymentsPage from '@/app/admin/payments/page';
import { api, type ApiOptions } from '@/lib/api';
import { money, priceState, statusPath } from '@/lib/front-desk';

vi.mock('@/lib/api', () => ({
  api: vi.fn(),
  describeApiError: (_: unknown, fallback: string) => fallback,
  ApiError: class extends Error {},
}));

let search = '';
vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams(search) }));

const mockApi = vi.mocked(api);

const invoice = (id: string, period: string, amount: number) => ({
  id,
  period,
  amount,
  dueDate: `${period}-10`,
  status: 'OVERDUE',
  paidAt: null,
});

const account = {
  member: { id: 'm1', firstName: 'Martín', lastName: 'López', email: 'm@gym.local' },
  summary: { paymentStatus: 'DEBT_TWO_OR_MORE', overdueInvoicesCount: 2, balance: 58000 },
  invoices: [invoice('nov', '2025-11', 28000), invoice('dic', '2025-12', 30000)],
  payments: [
    {
      id: 'p1',
      invoiceId: 'oct',
      period: '2025-10',
      method: 'CASH',
      status: 'APPROVED',
      amount: 28000,
      createdAt: '2025-10-05T15:00:00Z',
    },
  ],
};

const item = {
  memberId: 'm1',
  firstName: 'Martín',
  lastName: 'López',
  email: 'm@gym.local',
  status: 'DEBT_TWO_OR_MORE',
  overdueInvoicesCount: 2,
  overdueAmount: 58000,
  balance: 58000,
  nextDueDate: null,
};

const posted = (path: string) =>
  mockApi.mock.calls.find(
    ([p, o]) => p === path && (o as ApiOptions | undefined)?.method === 'POST',
  )?.[1] as ApiOptions | undefined;

beforeEach(() => {
  search = '';
  mockApi.mockReset();
  mockApi.mockImplementation((path: string, options?: ApiOptions) => {
    if (path === '/admin/billing/jobs/run') {
      return Promise.resolve({
        period: '2026-12',
        createdCount: 3,
        skippedCount: 1,
        markedOverdueCount: 0,
      } as never);
    }
    if (path === '/admin/prices' && options?.method === 'POST') {
      return Promise.resolve({ id: 'new', amount: 32000, validFrom: '2030-01-01' } as never);
    }
    if (path === '/admin/prices') {
      return Promise.resolve([{ id: 'cur', amount: 30000, validFrom: '2025-12-01' }] as never);
    }
    if (path === '/prices/current') {
      return Promise.resolve({ id: 'cur', amount: 30000, validFrom: '2025-12-01' } as never);
    }
    if (path.endsWith('/account')) return Promise.resolve(account as never);
    if (options?.method) return Promise.resolve({} as never);
    return Promise.resolve({ items: [item], total: 1 } as never);
  });
  window.matchMedia = vi.fn().mockReturnValue({ matches: true }) as never;
});

afterEach(cleanup);

const panel = () => within(screen.getByRole('complementary', { name: 'Cuenta corriente' }));

async function openAccount() {
  fireEvent.click(await screen.findByRole('button', { name: 'Cobrar a Martín López' }));
  await panel().findByRole('heading', { name: 'Cuenta corriente · Martín López' });
}

describe('helpers de mesa de entrada', () => {
  it('arma la consulta y clasifica las tarifas', () => {
    expect(statusPath({ status: '', search: '', page: 1 })).toBe(
      '/admin/members/payments-status?page=1&pageSize=8',
    );
    const price = { id: 'a', amount: 1, validFrom: '2027-01-01' };
    expect(priceState(price, 'a', '2026-12-12')).toBe('current');
    expect(priceState(price, 'b', '2026-12-12')).toBe('scheduled');
    expect(priceState(price, 'b', '2027-02-01')).toBe('previous');
    expect(money(28000.5)).toContain('28.000,5');
  });
});

describe('AdminPaymentsPage', () => {
  it('abre la cuenta del socio que llega desde recepción', async () => {
    search = 'memberId=m1';
    render(<AdminPaymentsPage />);

    expect(
      await panel().findByRole('heading', { name: 'Cuenta corriente · Martín López' }),
    ).toBeTruthy();
  });

  it('cobra la deuda más antigua y avisa que desbloquea el acceso', async () => {
    render(<AdminPaymentsPage />);
    await openAccount();

    const boxes = panel().getAllByRole('checkbox') as HTMLInputElement[];
    expect(boxes.map((b) => b.checked)).toEqual([true, false]);

    fireEvent.click(
      panel().getByRole('button', { name: 'Registrar pago manual y desbloquear QR' }),
    );

    await screen.findByText(/registrado para Martín López/);
    expect(posted('/admin/payments/manual')?.json).toEqual({
      invoiceIds: ['nov'],
      method: 'CASH',
      notes: null,
    });
  });

  it('no permite cobrar sin ninguna cuota marcada', async () => {
    render(<AdminPaymentsPage />);
    await openAccount();
    fireEvent.click(panel().getAllByRole('checkbox')[0]!);

    const button = panel().getByRole('button', {
      name: 'Registrar pago manual',
    }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
  });

  it('exige un motivo para reintegrar', async () => {
    render(<AdminPaymentsPage />);
    await openAccount();
    fireEvent.click(panel().getByRole('button', { name: 'Reintegrar Octubre 2025' }));

    const dialog = within(screen.getByRole('dialog'));
    const confirm = dialog.getByRole('button', {
      name: 'Confirmar reintegro',
    }) as HTMLButtonElement;
    expect(confirm.disabled).toBe(true);
    fireEvent.change(dialog.getByRole('textbox'), { target: { value: ' Cobro duplicado ' } });
    fireEvent.click(confirm);

    await screen.findByText(/Reintegro registrado/);
    expect(posted('/admin/payments/p1/refund')?.json).toEqual({ reason: 'Cobro duplicado' });
  });

  it('genera las cuotas del mes solo después de confirmar', async () => {
    render(<AdminPaymentsPage />);
    fireEvent.click(screen.getByRole('button', { name: 'Generar cuotas del mes' }));
    expect(posted('/admin/billing/jobs/run')).toBeUndefined();
    fireEvent.click(screen.getByRole('button', { name: 'Generar cuotas' }));

    expect(await screen.findByText(/3 generadas, 1 ya existían/)).toBeTruthy();
  });

  it('carga una tarifa nueva desde el historial', async () => {
    render(<AdminPaymentsPage />);
    fireEvent.click(await screen.findByRole('button', { name: /Precio vigente/ }));
    const dialog = within(screen.getByRole('dialog'));
    expect(await dialog.findByText('Vigente hoy')).toBeTruthy();

    fireEvent.change(dialog.getByLabelText('Nuevo valor mensual ($ ARS)'), {
      target: { value: '32000' },
    });
    fireEvent.change(dialog.getByLabelText('Vigente desde'), { target: { value: '2030-01-01' } });
    fireEvent.click(dialog.getByRole('button', { name: 'Guardar nueva tarifa' }));

    await screen.findByText(/Nueva tarifa de/);
    expect(posted('/admin/prices')?.json).toEqual({ amount: 32000, validFrom: '2030-01-01' });
  });
});
