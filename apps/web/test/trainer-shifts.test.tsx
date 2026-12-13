import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import TrainerSalaryPage from '@/app/trainer/salary/page';
import TrainerShiftsPage from '@/app/trainer/shifts/page';
import { SidebarShift } from '@/components/trainer/SidebarShift';
import { api, type ApiOptions } from '@/lib/api';
import { clock, monthStats, periodEnd, recentPeriods, span, type Shift } from '@/lib/shifts';

vi.mock('@/lib/api', () => ({
  api: vi.fn(),
  describeApiError: (err: unknown) => (err as Error).message,
}));

const mockApi = vi.mocked(api);

const closed: Shift = {
  id: 'old',
  checkIn: new Date(2020, 0, 5, 9).toISOString(),
  checkOut: new Date(2020, 0, 5, 13, 15).toISOString(),
  durationMinutes: 255,
  open: false,
};
const running = (): Shift => ({
  id: 'now',
  checkIn: new Date(Date.now() - 90 * 60 * 1000).toISOString(),
  checkOut: null,
  durationMinutes: null,
  open: true,
});

const salary = {
  period: '2026-12',
  hoursWorked: 84.5,
  hourlyRate: 5500,
  hoursAmount: 464750,
  studentsCount: 12,
  perStudentRate: 15500,
  studentsAmount: 186000,
  total: 650750,
};

let shifts: Shift[] = [];
const posts = () =>
  mockApi.mock.calls.filter(([, o]) => (o as ApiOptions | undefined)?.method === 'POST');

beforeEach(() => {
  shifts = [closed];
  mockApi.mockReset();
  mockApi.mockImplementation((path: string) => {
    if (path === '/trainer/shifts/check-in') {
      const shift = running();
      shifts = [shift, closed];
      return Promise.resolve(shift as never);
    }
    if (path === '/trainer/shifts/check-out') {
      shifts = [closed];
      return Promise.resolve({ ...closed, durationMinutes: 90 } as never);
    }
    if (path === '/trainer/shifts') return Promise.resolve(shifts as never);
    if (path === '/trainer/payrolls') {
      return Promise.resolve([
        {
          id: 'p1',
          period: '2026-11',
          hoursWorked: 96,
          studentsCount: 11,
          hoursAmount: 528000,
          studentsAmount: 170500,
          total: 698500,
          status: 'PAID',
          paidAt: '2026-12-02T12:00:00Z',
        },
      ] as never);
    }
    return Promise.resolve(salary as never);
  });
});

afterEach(cleanup);

describe('formatos de fichaje', () => {
  it('cronómetro, duraciones, mes y períodos', () => {
    expect(clock(11662)).toBe('03:14:22');
    expect(span(255)).toBe('4h 15m');
    expect(monthStats([closed], new Date(2020, 0, 20))).toMatchObject({ hours: 4.25, closed: 1 });
    expect(monthStats([closed], new Date(2020, 1, 1)).closed).toBe(0);
    expect(recentPeriods(new Date('2026-01-15T12:00:00Z'), 3)).toEqual([
      '2026-01',
      '2025-12',
      '2025-11',
    ]);
    expect(periodEnd('2026-02')).toBe('28/02');
  });
});

describe('TrainerShiftsPage', () => {
  it('ficha ingreso y egreso y sincroniza el menú', async () => {
    render(
      <>
        <SidebarShift />
        <TrainerShiftsPage />
      </>,
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Registrar ingreso (Check-in)' }));

    expect((await screen.findByRole('timer')).textContent).toMatch(/^01:30:0\d$/);
    expect(await screen.findByText('● TURNO ABIERTO')).toBeTruthy();
    expect(screen.getByText('1 h 30 min en sala')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Registrar egreso (Check-out)' }));

    await screen.findByText('Egreso registrado: 1h 30m trabajados.');
    await vi.waitFor(() => expect(screen.queryByText('● TURNO ABIERTO')).toBeNull());
    expect(posts()).toHaveLength(2);
  });

  it('si ya había un turno abierto muestra el error y el estado real', async () => {
    render(<TrainerShiftsPage />);
    const button = await screen.findByRole('button', { name: 'Registrar ingreso (Check-in)' });
    shifts = [running(), closed];
    mockApi.mockRejectedValueOnce(new Error('Ya tenés un turno abierto'));
    fireEvent.click(button);

    expect(await screen.findByText('Ya tenés un turno abierto')).toBeTruthy();
    expect(await screen.findByRole('timer')).toBeTruthy();
  });
});

describe('TrainerSalaryPage', () => {
  it('muestra el estimado, las nóminas y cambia de período', async () => {
    render(<TrainerSalaryPage />);

    expect(await screen.findByText(/650\.750/)).toBeTruthy();
    expect(screen.getByText(/12 alumnos activos/)).toBeTruthy();
    const table = await screen.findByRole('table');
    expect(within(table).getByText(/Pagada \(02\/12\)/)).toBeTruthy();

    const select = screen.getByLabelText('Período') as HTMLSelectElement;
    fireEvent.change(select, { target: { value: select.options[1]!.value } });
    await vi.waitFor(() =>
      expect(mockApi).toHaveBeenCalledWith(`/trainer/salary?period=${select.options[1]!.value}`),
    );
    expect(await screen.findByText('Mes cerrado')).toBeTruthy();
  });
});
