import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

const apiMock = vi.fn();
class FakeApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public code?: string,
  ) {
    super(message);
  }
}
vi.mock('@/lib/api', () => ({
  api: (...a: unknown[]) => apiMock(...a),
  ApiError: FakeApiError,
  describeApiError: (_e: unknown, f: string) => f,
}));
vi.mock('@/lib/auth-context', () => ({
  useAuth: () => ({ user: { fullName: 'Juan Pérez' } }),
}));

const { default: InvoicesPage } = await import('@/app/member/invoices/page');

const inv = (
  id: string,
  period: string,
  dueDate: string,
  status: string,
  paidAt: string | null = null,
) => ({
  id,
  period,
  amount: 30000,
  dueDate,
  status,
  paidAt,
});

let invoices: ReturnType<typeof inv>[];

function setup() {
  apiMock.mockImplementation(
    (path: string, opts?: { method?: string; json?: { invoiceId: string } }) => {
      if (path === '/me/invoices') return Promise.resolve(invoices);
      if (path === '/prices/current')
        return Promise.resolve({ id: 'p', amount: 30000, validFrom: '2026-01-01' });
      if (path.endsWith('/checkout') && opts?.method === 'POST')
        return Promise.resolve({
          paymentId: 'pay1',
          externalId: 'sim-pay-1',
          invoiceId: path.split('/')[3],
        });
      if (path === '/billing/simulate') {
        invoices = invoices.map((i) =>
          i.id === opts?.json?.invoiceId
            ? { ...i, status: 'PAID', paidAt: new Date().toISOString() }
            : i,
        );
        return Promise.resolve({ status: 'APPROVED', processed: true });
      }
      return Promise.reject(new Error('inesperado ' + path));
    },
  );
}

describe('Mis cuotas', () => {
  beforeEach(() => {
    apiMock.mockReset();
    invoices = [
      inv('i2', '2027-01', '2099-01-10', 'PENDING'),
      inv('i1', '2026-12', '2026-12-10', 'PAID', '2026-12-03T15:00:00.000Z'),
    ];
    setup();
  });
  afterEach(cleanup);

  it('muestra valor vigente, cuota pendiente, histórico y banner al día', async () => {
    render(<InvoicesPage />);
    expect(await screen.findByText(/Valor vigente de la cuota: .*30\.000 \/ mes/)).toBeTruthy();
    expect(screen.getAllByText('Enero 2027').length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: /Pagar ahora la cuota de Enero 2027/ })).toBeTruthy();
    expect(screen.getByText('Diciembre 2026')).toBeTruthy();
    expect(screen.getByText(/Pagada \(03\/12\)/)).toBeTruthy();
    expect(screen.getByTestId('access-banner').textContent).toContain('Estás al día');
  });

  it('con 1 cuota vencida avisa; con 2 bloquea', async () => {
    invoices = [inv('a', '2026-11', '2026-11-10', 'OVERDUE')];
    const { unmount } = render(<InvoicesPage />);
    expect((await screen.findByTestId('access-banner')).textContent).toContain(
      'ingresar con aviso',
    );
    unmount();

    invoices = [
      inv('a', '2026-10', '2026-10-10', 'OVERDUE'),
      inv('b', '2026-11', '2026-11-10', 'OVERDUE'),
    ];
    render(<InvoicesPage />);
    await waitFor(() =>
      expect(screen.getByTestId('access-banner').textContent).toContain('bloqueado'),
    );
  });

  it('el checkout muestra el total de la cuota elegida y el socio', async () => {
    render(<InvoicesPage />);
    const panel = await screen.findByRole('complementary', { name: 'Checkout de pago' });
    expect(within(panel).getByText('Práctica · sin cargo real')).toBeTruthy();
    expect(within(panel).getByText('Juan Pérez')).toBeTruthy();
    expect(within(panel).getByTestId('checkout-total').textContent).toMatch(/30\.000 ARS/);
  });

  it('al confirmar: crea el checkout, acredita el pago y la cuota pasa a pagada', async () => {
    render(<InvoicesPage />);
    await screen.findByRole('button', { name: /Pagar ahora la cuota de Enero 2027/ });
    fireEvent.click(screen.getByRole('button', { name: /Confirmar pago simulado/ }));

    expect(await screen.findByText(/Pago acreditado/)).toBeTruthy();
    expect(apiMock).toHaveBeenCalledWith('/billing/invoices/i2/checkout', { method: 'POST' });
    expect(apiMock).toHaveBeenCalledWith('/billing/simulate', {
      method: 'POST',
      baseUrl: '',
      json: { externalId: 'sim-pay-1', invoiceId: 'i2' },
    });
    // La lista se vuelve a pedir: ya no hay pendientes y Enero 2027 figura como pagada.
    await waitFor(() => expect(screen.getByText('No tenés cuotas pendientes')).toBeTruthy());
    expect(screen.getAllByText(/Pagada \(\d\d\/\d\d\)/, { selector: 'td' })).toHaveLength(2);
  });

  it('si el pago es rechazado lo informa y la cuota sigue pendiente', async () => {
    apiMock.mockImplementation((path: string) => {
      if (path === '/me/invoices') return Promise.resolve(invoices);
      if (path === '/prices/current')
        return Promise.resolve({ id: 'p', amount: 30000, validFrom: 'x' });
      if (path.endsWith('/checkout')) return Promise.resolve({ externalId: 'sim-pay-2' });
      return Promise.resolve({ status: 'REJECTED' });
    });
    render(<InvoicesPage />);
    await screen.findByRole('button', { name: /Pagar ahora la cuota de Enero 2027/ });
    fireEvent.click(screen.getByRole('button', { name: /Confirmar pago simulado/ }));

    expect((await screen.findByRole('alert')).textContent).toContain('rechazado');
    expect(screen.getByRole('button', { name: /Pagar ahora la cuota de Enero 2027/ })).toBeTruthy();
  });

  it('si la firma del webhook no coincide, lo explica', async () => {
    apiMock.mockImplementation((path: string) => {
      if (path === '/me/invoices') return Promise.resolve(invoices);
      if (path === '/prices/current')
        return Promise.resolve({ id: 'p', amount: 30000, validFrom: 'x' });
      if (path.endsWith('/checkout')) return Promise.resolve({ externalId: 'sim-pay-3' });
      return Promise.reject(new FakeApiError(502, 'x', 'WEBHOOK_SIGNATURE_INVALID'));
    });
    render(<InvoicesPage />);
    await screen.findByRole('button', { name: /Pagar ahora la cuota de Enero 2027/ });
    fireEvent.click(screen.getByRole('button', { name: /Confirmar pago simulado/ }));
    expect((await screen.findByRole('alert')).textContent).toContain('MP_WEBHOOK_SECRET');
  });

  it('sin precio vigente igual muestra las cuotas', async () => {
    apiMock.mockImplementation((path: string) =>
      path === '/me/invoices'
        ? Promise.resolve(invoices)
        : Promise.reject(new FakeApiError(404, 'no')),
    );
    render(<InvoicesPage />);
    expect(await screen.findByText(/No se pudo consultar el valor vigente/)).toBeTruthy();
    expect(screen.getAllByText('Enero 2027').length).toBeGreaterThan(0);
  });
});
