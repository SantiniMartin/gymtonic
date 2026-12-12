import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import TrainerStudentsPage from '@/app/trainer/page';
import { api } from '@/lib/api';
import {
  ageOn,
  bodySummary,
  complianceLabel,
  scheduleSummary,
  type StudentListItem,
} from '@/lib/trainer';

vi.mock('@/lib/api', () => ({
  api: vi.fn(),
  apiBlob: vi.fn(),
  describeApiError: (_: unknown, fallback: string) => fallback,
}));

const mockApi = vi.mocked(api);
const today = new Date().getDay();

const student = (id: string, name: string, over: Partial<StudentListItem>): StudentListItem => ({
  id,
  firstName: name,
  lastName: 'Test',
  fullName: `${name} Test`,
  email: `${id}@gym.local`,
  activeRoutine: { id: 'r1', name: 'Hipertrofia' },
  feeStatus: 'UP_TO_DATE',
  schedules: [{ dayOfWeek: today, startTime: '18:00', endTime: '19:30' }],
  ...over,
});

const juan = student('juan', 'Juan', {});
const carla = student('carla', 'Carla', {
  activeRoutine: null,
  schedules: [{ dayOfWeek: (today + 1) % 7, startTime: '18:30', endTime: '19:30' }],
});

const detail = (s: StudentListItem) => ({
  ...s,
  birthDate: '2000-01-01',
  membershipStartDate: '2026-07-01',
  overdueInvoices: 0,
  progress: [
    { id: 'a', date: '2026-10-01', weightKg: 82, heightCm: 178, bmi: 25.9, notes: null },
    { id: 'b', date: '2026-12-01', weightKg: 78.4, heightCm: 178, bmi: 24.7, notes: 'Bien' },
  ],
  adherence: { sessions30d: 14, lastCheckAt: null, days: [] },
});

beforeEach(() => {
  mockApi.mockReset();
  mockApi.mockImplementation((path: string) => {
    if (path === '/trainer/students/juan') return Promise.resolve(detail(juan) as never);
    if (path === '/trainer/students/carla') return Promise.resolve(detail(carla) as never);
    if (path === '/trainer/routines/r1') {
      return Promise.resolve({
        id: 'r1',
        name: 'Plan Hipertrofia',
        days: [{ id: 'd1', order: 1, dayOfWeek: null, title: 'Piernas', exercises: [] }],
      } as never);
    }
    return Promise.resolve({ items: [juan, carla], total: 2 } as never);
  });
  window.matchMedia = vi.fn().mockReturnValue({ matches: true }) as never;
});

afterEach(cleanup);

const panel = () => within(screen.getByRole('region', { name: 'Ficha del alumno' }));
const list = () => within(screen.getByRole('list', { name: 'Alumnos' }));

describe('reglas del panel del entrenador', () => {
  it('resume horarios, edad, peso y cumplimiento', () => {
    expect(
      scheduleSummary([
        { dayOfWeek: 0, startTime: '10:00', endTime: '11:00' },
        { dayOfWeek: 1, startTime: '18:00', endTime: '19:00' },
      ]),
    ).toBe('Lun / Dom · 10:00 y 18:00');
    expect(ageOn('2000-12-20', new Date(2026, 11, 12))).toBe(25);
    expect(bodySummary([])).toEqual({ text: 'Sin controles', change: null });
    expect(
      complianceLabel(
        { dayId: 'd', lastDate: '2026-12-12', completedExercises: 3, wholeDay: false },
        5,
        '2026-12-12',
      ),
    ).toBe('Hoy · 3/5 en curso');
    expect(
      complianceLabel(
        { dayId: 'd', lastDate: '2026-12-04', completedExercises: 0, wholeDay: true },
        6,
        '2026-12-12',
      ),
    ).toBe('Vie 04/12 · 6/6');
  });
});

describe('TrainerStudentsPage', () => {
  it('abre la ficha del primer alumno con su rutina', async () => {
    render(<TrainerStudentsPage />);

    expect(await screen.findByText('Plan Hipertrofia')).toBeTruthy();
    expect(panel().getByRole('heading', { name: 'Juan Test' })).toBeTruthy();
    expect(panel().getByText('14 sesiones')).toBeTruthy();
    expect(panel().getByRole('link', { name: 'Editar rutina' }).getAttribute('href')).toBe(
      '/trainer/routines?member=juan&routine=r1',
    );
  });

  it('filtra por hoy y sin rutina, y busca por nombre', async () => {
    render(<TrainerStudentsPage />);
    await screen.findByRole('list', { name: 'Alumnos' });

    fireEvent.click(screen.getByRole('button', { name: 'Hoy (1)' }));
    expect(list().queryByText('Carla Test')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Sin rutina (1)' }));
    expect(list().getByText('Carla Test')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Todos (2)' }));
    fireEvent.change(screen.getByLabelText('Buscar alumno'), { target: { value: 'juan' } });
    expect(list().queryByText('Carla Test')).toBeNull();
  });

  it('lleva al constructor con el alumno sin rutina preseleccionado', async () => {
    render(<TrainerStudentsPage />);
    fireEvent.click(await screen.findByRole('button', { name: /^Carla Test/ }));

    const link = await panel().findByRole('link', { name: '+ Crear rutina para Carla' });
    expect(link.getAttribute('href')).toBe('/trainer/routines?member=carla');
  });

  it('muestra la evolución del alumno', async () => {
    render(<TrainerStudentsPage />);
    await screen.findByText('Plan Hipertrofia');
    fireEvent.click(panel().getByRole('tab', { name: 'Evolución física' }));

    expect(panel().getByRole('img', { name: /de 82,0 kg a 78,4 kg/ })).toBeTruthy();
    expect(panel().getByText('01/12/2026')).toBeTruthy();
  });
});
