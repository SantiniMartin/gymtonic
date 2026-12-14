import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import AdminPayrollPage from '@/app/admin/payroll/page';
import { api, type ApiOptions } from '@/lib/api';
import { periodRange, shiftCorrection, shiftForm, type AdminPayroll } from '@/lib/payroll';
import type { Shift } from '@/lib/shifts';

vi.mock('@/lib/api', () => ({
  api: vi.fn(),
  describeApiError: (err: unknown) => (err as Error).message,
  ApiError: class extends Error {},
}));

const mockApi = vi.mocked(api);

const forgotten: Shift = {
  id: 's1',
  checkIn: new Date(2026, 11, 3, 16, 0, 42).toISOString(),
  checkOut: null,
  durationMinutes: null,
  open: true,
};

const payroll = (id: string, name: string, status: 'PENDING' | 'PAID'): AdminPayroll => ({
  id,
  period: '2026-12',
  hoursWorked: 10,
  studentsCount: 2,
  hoursAmount: 55000,
  studentsAmount: 31000,
  total: 86000,
  status,
  paidAt: status === 'PAID' ? '2026-12-05T12:00:00Z' : null,
  trainer: { id: `t-${id}`, firstName: name, lastName: 'Ruiz', email: `${id}@gym.local` },
});

const calls = (method: string) =>
  mockApi.mock.calls.filter(([, o]) => (o as ApiOptions | undefined)?.method === method);

beforeEach(() => {
  mockApi.mockReset();
  mockApi.mockImplementation((path: string) => {
    if (path === '/admin/payroll/generate') {
      return Promise.resolve({
        generatedCount: 0,
        updatedCount: 1,
        skippedPaidCount: 1,
      } as never);
    }
    if (path.startsWith('/admin/payroll?')) {
      return Promise.resolve([
        payroll('a', 'Laura', 'PENDING'),
        payroll('b', 'Camila', 'PAID'),
      ] as never);
    }
    if (path.startsWith('/admin/shifts?')) return Promise.resolve([forgotten] as never);
    return Promise.resolve({} as never);
  });
});

afterEach(cleanup);

describe('corrección de turnos', () => {
  it('solo envía lo que cambia y pasa al día siguiente si hace falta', () => {
    expect(periodRange('2026-02')).toEqual({ from: '2026-02-01', to: '2026-02-28' });

    const form = shiftForm(forgotten);
    expect(shiftCorrection(forgotten, form)?.changes).toEqual({});

    const night = shiftCorrection(forgotten, { ...form, checkOut: '01:00' })!;
    expect(night.overnight).toBe(true);
    expect(night.changes).toEqual({ checkOut: new Date(2026, 11, 4, 1, 0).toISOString() });
  });
});

describe('AdminPayrollPage', () => {
  it('muestra los totales y solo deja pagar las pendientes, con confirmación', async () => {
    render(<AdminPayrollPage />);

    expect(await screen.findByText(/172\.000/)).toBeTruthy();
    const buttons = screen.getAllByRole('button', { name: 'Marcar pagada' });
    expect(buttons).toHaveLength(1);

    fireEvent.click(buttons[0]!);
    expect(calls('POST')).toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar pago' }));

    await screen.findByText('Nómina de Laura Ruiz marcada como pagada.');
    expect(calls('POST')[0]![0]).toBe('/admin/payroll/a/pay');
  });

  it('corrige un turno olvidado y recalcula la nómina', async () => {
    render(<AdminPayrollPage />);
    fireEvent.click((await screen.findAllByRole('button', { name: 'Revisar turnos' }))[0]!);

    const drawer = screen.getByRole('dialog');
    fireEvent.click(await within(drawer).findByRole('button', { name: 'Editar' }));
    fireEvent.change(within(drawer).getByLabelText(/Hora de egreso/), {
      target: { value: '21:00' },
    });
    const save = within(drawer).getByRole('button', { name: 'Guardar corrección y recalcular' });
    expect((save as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(within(drawer).getByLabelText(/Nota de auditoría/), {
      target: { value: 'Olvidó fichar la salida' },
    });
    fireEvent.click(save);

    await screen.findByText(/Turno corregido\. Nómina calculada/);
    expect(calls('PUT')[0]).toEqual([
      '/admin/shifts/s1',
      {
        method: 'PUT',
        json: {
          checkOut: new Date(2026, 11, 3, 21, 0).toISOString(),
          note: 'Olvidó fichar la salida',
        },
      },
    ]);
    expect(calls('POST')[0]![0]).toBe('/admin/payroll/generate');
  });

  it('agrega un turno que no se fichó y recalcula la nómina', async () => {
    render(<AdminPayrollPage />);
    fireEvent.click((await screen.findAllByRole('button', { name: 'Revisar turnos' }))[0]!);

    const drawer = screen.getByRole('dialog');
    fireEvent.click(
      await within(drawer).findByRole('button', { name: '+ Agregar turno manual omitido' }),
    );
    const fill = (label: RegExp, value: string) =>
      fireEvent.change(within(drawer).getByLabelText(label), { target: { value } });
    fill(/Fecha/, '2026-12-01');
    fill(/Hora de ingreso/, '16:00');
    fill(/Hora de egreso/, '21:00');
    fill(/Nota de auditoría/, 'No fichó ese día');
    fireEvent.click(within(drawer).getByRole('button', { name: 'Agregar turno y recalcular' }));

    await screen.findByText(/Turno agregado\. Nómina calculada/);
    expect(calls('POST')[0]).toEqual([
      '/admin/shifts',
      {
        method: 'POST',
        json: {
          trainerId: 't-a',
          checkIn: new Date(2026, 11, 1, 16, 0).toISOString(),
          checkOut: new Date(2026, 11, 1, 21, 0).toISOString(),
          note: 'No fichó ese día',
        },
      },
    ]);
    expect(calls('POST')[1]![0]).toBe('/admin/payroll/generate');
  });

  it('los turnos de una nómina pagada son de solo lectura', async () => {
    render(<AdminPayrollPage />);
    fireEvent.click((await screen.findAllByRole('button', { name: 'Revisar turnos' }))[1]!);

    const drawer = screen.getByRole('dialog');
    await within(drawer).findByText('Turno abierto');
    expect(within(drawer).queryByRole('button', { name: 'Editar' })).toBeNull();
    expect(within(drawer).queryByRole('button', { name: /Agregar turno/ })).toBeNull();
  });
});
