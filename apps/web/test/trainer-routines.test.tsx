import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import TrainerRoutinesPage from '@/app/trainer/routines/page';
import { RoutineBuilder } from '@/components/trainer/RoutineBuilder';
import { api, type ApiOptions } from '@/lib/api';
import {
  draftErrors,
  draftFrom,
  emptyDraft,
  payloadOf,
  validityLabel,
  type TrainerRoutine,
} from '@/lib/routine-builder';

vi.mock('@/lib/api', () => ({
  api: vi.fn(),
  apiBlob: vi.fn(),
  describeApiError: (_: unknown, fallback: string) => fallback,
  ApiError: class extends Error {},
}));
const router = { push: vi.fn(), replace: vi.fn() };
vi.mock('next/navigation', () => ({ useRouter: () => router }));

const mockApi = vi.mocked(api);

const catalog = (externalId: string, name: string) => ({
  externalId,
  name,
  gifUrl: null,
  targetMuscles: ['quads'],
  bodyParts: ['upper legs'],
  equipments: ['barbell'],
  secondaryMuscles: [],
  instructions: [],
});

const row = (id: string, order: number, name: string) => ({
  id,
  order,
  sets: 4,
  reps: '8',
  restSec: 90,
  weightKg: 80,
  notes: null,
  exercise: catalog(id, name),
});

const routine: TrainerRoutine = {
  id: 'r1',
  memberId: 'juan',
  name: 'Hipertrofia',
  description: null,
  startDate: '2026-11-01',
  endDate: '2027-01-23',
  active: true,
  days: [
    {
      id: 'd1',
      order: 1,
      dayOfWeek: 1,
      title: 'Piernas',
      exercises: [row('e1', 1, 'sled squat'), row('e2', 2, 'sled press')],
    },
  ],
};

const students = [
  {
    id: 'juan',
    firstName: 'Juan',
    lastName: 'Pérez',
    fullName: 'Juan Pérez',
    email: 'j@gym.local',
    activeRoutine: null,
    feeStatus: 'UP_TO_DATE' as const,
    schedules: [],
  },
];

const sent = (method: string) =>
  mockApi.mock.calls.filter(([, o]) => (o as ApiOptions | undefined)?.method === method);

beforeEach(() => {
  mockApi.mockReset();
  router.push.mockReset();
  router.replace.mockReset();
  mockApi.mockImplementation((path: string, options?: ApiOptions) => {
    if (options?.method) return Promise.resolve({ ...routine, id: 'r1' } as never);
    if (path === '/exercises/filters') {
      return Promise.resolve({ bodyParts: [], equipments: [], targetMuscles: [] } as never);
    }
    if (path.startsWith('/exercises?')) {
      return Promise.resolve({ items: [catalog('new1', 'walking lunge')], total: 1 } as never);
    }
    if (path === '/trainer/routines') return Promise.resolve([routine] as never);
    return Promise.resolve({ items: students, total: 1 } as never);
  });
  window.matchMedia = vi.fn().mockReturnValue({ matches: true }) as never;
});

afterEach(cleanup);

const rows = () =>
  within(screen.getByRole('list', { name: 'Ejercicios del día' }))
    .queryAllByRole('listitem')
    .map((li) => li.textContent ?? '');

describe('borrador de rutina', () => {
  it('conserva los ids y numera según la posición', () => {
    const body = payloadOf(draftFrom(routine));

    expect(body.days[0]).toMatchObject({ id: 'd1', order: 1, dayOfWeek: 1 });
    expect(body.days[0]!.exercises[1]).toMatchObject({ id: 'e2', order: 2, weightKg: 80 });
  });

  it('dice qué falta antes de guardar y calcula la semana', () => {
    expect(draftErrors(emptyDraft('', '2026-12-12'))).toEqual([
      'Poné un nombre al plan.',
      'Elegí el alumno.',
      'Día 1: sumá al menos un ejercicio.',
    ]);
    expect(validityLabel(routine, '2026-12-12')).toBe('Semana 6 de 12 · Vigente');
    expect(validityLabel({ ...routine, active: false }, '2026-12-12')).toBe('Ciclo cerrado');
  });
});

describe('RoutineBuilder', () => {
  it('crea una rutina con un ejercicio sumado desde el catálogo', async () => {
    render(
      <RoutineBuilder
        students={students}
        routineId={null}
        initial={emptyDraft('juan', '2026-12-12')}
      />,
    );
    fireEvent.change(screen.getByLabelText('Nombre del plan'), { target: { value: 'Base' } });
    fireEvent.click(await screen.findByRole('button', { name: 'Sumar walking lunge' }));
    fireEvent.click(screen.getByRole('button', { name: 'Guardar rutina' }));

    await vi.waitFor(() =>
      expect(router.replace).toHaveBeenCalledWith('/trainer/routines/r1?saved=1'),
    );
    expect(sent('POST')[0]![1]).toMatchObject({
      json: {
        memberId: 'juan',
        name: 'Base',
        days: [{ order: 1, exercises: [{ exerciseExternalId: 'new1', sets: 4, order: 1 }] }],
      },
    });
  });

  it('no envía nada si la rutina está incompleta', () => {
    render(
      <RoutineBuilder
        students={students}
        routineId={null}
        initial={emptyDraft('', '2026-12-12')}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Guardar rutina' }));

    expect(screen.getByText('Elegí el alumno.')).toBeTruthy();
    expect(sent('POST')).toHaveLength(0);
  });

  it('reordena, quita y guarda con PUT manteniendo los ids', async () => {
    render(<RoutineBuilder students={students} routineId="r1" initial={draftFrom(routine)} />);
    expect((screen.getByLabelText('Alumno asignado') as HTMLSelectElement).disabled).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: 'Bajar sled squat' }));
    expect(rows()[0]).toContain('sled press');
    fireEvent.click(screen.getByRole('button', { name: 'Quitar sled press' }));
    fireEvent.click(screen.getByRole('button', { name: 'Guardar rutina' }));

    await screen.findByText(/Rutina guardada/);
    const json = (sent('PUT')[0]![1] as ApiOptions).json as ReturnType<typeof payloadOf>;
    expect(json.days[0]!.exercises).toEqual([expect.objectContaining({ id: 'e1', order: 1 })]);
  });

  it('pide confirmación para salir con cambios sin guardar', () => {
    render(<RoutineBuilder students={students} routineId="r1" initial={draftFrom(routine)} />);
    fireEvent.change(screen.getByLabelText('Nombre del plan'), { target: { value: 'Otro' } });
    fireEvent.click(screen.getByRole('button', { name: '← Volver a mis rutinas' }));

    expect(router.push).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Descartar cambios' })).toBeTruthy();
  });
});

describe('TrainerRoutinesPage', () => {
  it('lista, desactiva y elimina con confirmación', async () => {
    render(<TrainerRoutinesPage />);
    const list = await screen.findByRole('list', { name: 'Rutinas' });
    expect(list.textContent).toContain('1 día · 2 ejercicios');
    expect(list.textContent).toContain('Juan Pérez');

    fireEvent.click(within(list).getByRole('button', { name: 'Desactivar' }));
    await screen.findByText('"Hipertrofia" quedó inactiva.');
    expect(sent('PUT')[0]![1]).toMatchObject({ json: { active: false } });

    fireEvent.click(
      within(screen.getByRole('list', { name: 'Rutinas' })).getByRole('button', {
        name: 'Eliminar',
      }),
    );
    expect(sent('DELETE')).toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: 'Eliminar definitivamente' }));
    await screen.findByText('"Hipertrofia" fue eliminada.');
    expect(sent('DELETE')[0]![0]).toBe('/trainer/routines/r1');
  });
});
