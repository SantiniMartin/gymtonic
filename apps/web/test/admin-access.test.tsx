import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import AdminAccessPage from '@/app/admin/access/page';
import { RESCAN_COOLDOWN_MS } from '@/components/admin/QrCameraScanner';
import { api } from '@/lib/api';
import { debtDetail, logsPath } from '@/lib/access';

vi.mock('@/lib/api', () => ({
  api: vi.fn(),
  describeApiError: (err: unknown) => (err as Error).message,
}));

const camera = {
  read: (_token: string) => {},
  start: vi.fn(),
  stop: vi.fn(),
};
vi.mock('html5-qrcode', () => ({
  Html5Qrcode: class {
    start(_camera: unknown, _config: unknown, onSuccess: (token: string) => void) {
      camera.read = onSuccess;
      return camera.start() as Promise<null>;
    }
    stop() {
      camera.stop();
      return Promise.resolve();
    }
    clear() {}
  },
}));

const mockApi = vi.mocked(api);
const member = { id: 'm1', firstName: 'Martín', lastName: 'López', email: 'm@gym.local' };

const scan = (result: string, over: object = {}) => ({
  id: 's1',
  result,
  reason: 'Adeuda 2 o más cuotas',
  warning: null,
  unpaidInvoices: result === 'ALLOWED' ? 0 : 2,
  nextDueDate: result === 'ALLOWED' ? '2027-01-10' : null,
  scannedAt: new Date().toISOString(),
  duplicate: false,
  member,
  ...over,
});

const invoice = (period: string, amount: number) => ({
  id: period,
  period,
  amount,
  dueDate: `${period}-10`,
  status: 'OVERDUE',
  paidAt: null,
});

let answer = scan('DENIED');
const scans = () => mockApi.mock.calls.filter(([path]) => path === '/access/scan');

beforeEach(() => {
  answer = scan('DENIED');
  camera.start.mockReset().mockResolvedValue(null);
  camera.stop.mockReset();
  mockApi.mockReset();
  mockApi.mockImplementation((path: string) => {
    if (path === '/access/scan') return Promise.resolve(answer as never);
    if (path.endsWith('/account')) {
      return Promise.resolve({
        invoices: [invoice('2025-11', 28000), invoice('2025-12', 30000)],
      } as never);
    }
    return Promise.resolve({
      items: [
        { ...scan('WARNED'), id: 'hoy' },
        { ...scan('ALLOWED'), id: 'viejo', scannedAt: '2020-01-01T10:00:00Z' },
      ],
    } as never);
  });
});

afterEach(cleanup);

const card = () => within(screen.getByRole('region', { name: 'Resultado del ingreso' }));

function typeToken(value: string) {
  fireEvent.change(screen.getByLabelText('Token del QR'), { target: { value } });
  fireEvent.click(screen.getByRole('button', { name: 'Validar token' }));
}

describe('reglas de recepción', () => {
  it('detalla la deuda y pide una ventana de tres días', () => {
    const detail = debtDetail(
      [invoice('2025-12', 30000), invoice('2025-11', 28000)] as never,
      '2026-01-01',
    );
    expect(detail?.summary).toContain('Noviembre 2025 + Diciembre 2025');
    expect(detail?.summary).toContain('58.000');
    expect(logsPath('2026-12-13', 'DENIED')).toBe(
      '/admin/access-logs?from=2026-12-12&to=2026-12-14&pageSize=100&result=DENIED',
    );
  });
});

describe('AdminAccessPage', () => {
  it('bloquea con el detalle de la deuda y deriva al cobro', async () => {
    render(<AdminAccessPage />);
    typeToken(' tok-1 ');

    expect(await card().findByText('Acceso denegado por morosidad')).toBeTruthy();
    expect(card().getByText(/Noviembre 2025 \+ Diciembre 2025/)).toBeTruthy();
    expect(
      card()
        .getByRole('link', { name: /desbloquear QR/ })
        .getAttribute('href'),
    ).toBe('/admin/payments?memberId=m1');
    expect(scans()[0]![1]).toMatchObject({ json: { token: 'tok-1' } });
    expect((screen.getByLabelText('Token del QR') as HTMLInputElement).value).toBe('');
  });

  it('muestra el acceso permitido y solo los ingresos de hoy', async () => {
    answer = scan('ALLOWED', { warning: 'Tu cuota vence el 15/12' });
    render(<AdminAccessPage />);
    typeToken('tok-2');

    expect(await card().findByText('Acceso permitido')).toBeTruthy();
    expect(card().getByText('Tu cuota vence el 15/12')).toBeTruthy();
    expect(card().queryByRole('link')).toBeNull();
    const table = await screen.findByRole('table');
    expect(within(table).getAllByRole('row')).toHaveLength(2); // encabezado y el de hoy
  });

  it('informa un QR vencido', async () => {
    render(<AdminAccessPage />);
    mockApi.mockRejectedValueOnce(new Error('QR inválido o vencido'));
    typeToken('viejo');

    expect(await card().findByText('QR inválido o vencido')).toBeTruthy();
  });

  it('lee con la cámara una sola vez el mismo código y la apaga', async () => {
    render(<AdminAccessPage />);
    fireEvent.click(screen.getByRole('button', { name: 'Encender cámara' }));
    await screen.findByText('● Cámara activa', { normalizer: (t) => t.trim() });

    vi.useFakeTimers();
    try {
      await act(async () => camera.read('qr-1'));
      await act(async () => camera.read('qr-1'));
      expect(scans()).toHaveLength(1);

      vi.advanceTimersByTime(RESCAN_COOLDOWN_MS + 1);
      await act(async () => camera.read('qr-1'));
      expect(scans()).toHaveLength(2);
    } finally {
      vi.useRealTimers();
    }

    fireEvent.click(screen.getByRole('button', { name: 'Apagar cámara' }));
    await vi.waitFor(() => expect(camera.stop).toHaveBeenCalledOnce());
  });

  it('explica cuando el navegador niega la cámara', async () => {
    camera.start.mockRejectedValue('NotAllowedError: Permission denied');
    render(<AdminAccessPage />);
    fireEvent.click(screen.getByRole('button', { name: 'Encender cámara' }));

    expect(await screen.findByText(/no tiene permiso para usar la cámara/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Encender cámara' })).toBeTruthy();
  });
});
