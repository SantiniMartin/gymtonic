import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

const apiMock = vi.fn();
const apiBlobMock = vi.fn();
vi.mock('@/lib/api', () => ({
  api: (...a: unknown[]) => apiMock(...a),
  apiBlob: (...a: unknown[]) => apiBlobMock(...a),
  describeApiError: (_e: unknown, f: string) => f,
}));

const { default: RoutinesPage } = await import('@/app/member/routines/page');

const ex = (id: string, order: number, name: string, notes: string | null = null) => ({
  id,
  order,
  sets: 4,
  reps: '8',
  restSec: 90,
  weightKg: 85,
  notes,
  exercise: {
    externalId: '0586',
    name,
    gifUrl: 'https://cdn.example/gif.gif',
    targetMuscles: ['hamstrings'],
    bodyParts: ['upper legs'],
    equipments: ['leverage machine'],
    secondaryMuscles: ['calves'],
    instructions: ['Ajustá el rodillo.', 'Flexioná las rodillas.'],
  },
});

const today = new Date();
const routine = {
  id: 'r1',
  name: 'Plan Hipertrofia',
  description: null,
  startDate: '2026-11-01',
  endDate: '2027-01-31',
  days: [
    {
      id: 'd1',
      order: 1,
      dayOfWeek: today.getDay(),
      title: 'Piernas',
      exercises: [
        ex('e1', 1, 'Sentadilla'),
        ex('e2', 2, 'Peso muerto'),
        ex('e3', 3, 'Camilla', 'No despegues la cadera.'),
      ],
    },
    {
      id: 'd2',
      order: 2,
      dayOfWeek: (today.getDay() + 1) % 7,
      title: 'Empuje',
      exercises: [ex('e4', 1, 'Press')],
    },
  ],
};

const checkOf = (id: string, exerciseId: string) => ({
  id,
  clientId: null,
  completedAt: new Date().toISOString(),
  routine: { id: 'r1', name: 'Plan Hipertrofia' },
  day: { id: 'd1', title: 'Piernas' },
  exercise: { id: exerciseId, name: exerciseId },
});

let history: ReturnType<typeof checkOf>[];

function setup() {
  apiMock.mockImplementation((path: string, opts?: { method?: string; json?: unknown }) => {
    if (path === '/me/routines') return Promise.resolve([routine]);
    if (path.startsWith('/me/history'))
      return Promise.resolve([
        { date: 'x', routines: [{ routineId: 'r1', routineName: 'P', checks: history }] },
      ]);
    if (path === '/me/routines/checks' && opts?.method === 'POST') {
      const body = opts.json as { routineExerciseId: string; clientId: string };
      return Promise.resolve({
        ...checkOf('new-' + body.routineExerciseId, body.routineExerciseId),
        clientId: body.clientId,
      });
    }
    if (path === '/me/routines/checks/batch') {
      const body = opts?.json as { checks: { routineExerciseId: string }[] };
      return Promise.resolve({
        items: body.checks.map((c) => checkOf('b-' + c.routineExerciseId, c.routineExerciseId)),
      });
    }
    if (opts?.method === 'DELETE') return Promise.resolve(null);
    return Promise.reject(new Error('inesperado ' + path));
  });
}

const progress = () => screen.getByTestId('day-progress').textContent;

describe('Mis rutinas', () => {
  beforeEach(() => {
    apiMock.mockReset();
    apiBlobMock.mockReset();
    history = [checkOf('c1', 'e1')];
    window.matchMedia = vi
      .fn()
      .mockReturnValue({ matches: true }) as unknown as typeof window.matchMedia;
    setup();
  });
  afterEach(cleanup);

  it('abre el día de hoy y muestra el progreso real', async () => {
    render(<RoutinesPage />);
    expect(
      await screen.findByText('Plan Hipertrofia · Vigente del 01/11/2026 al 31/01/2027'),
    ).toBeTruthy();
    expect(progress()).toBe('1 de 3 ejercicios completados');
    expect(
      screen.getByRole('checkbox', { name: 'Desmarcar Sentadilla' }).getAttribute('aria-checked'),
    ).toBe('true');
    expect(screen.getByRole('button', { name: 'Historial (1)' })).toBeTruthy();
  });

  it('pide los checks desde hoy aunque la rutina empiece más adelante', async () => {
    apiMock.mockImplementation((path: string) =>
      Promise.resolve(
        path === '/me/routines'
          ? [{ ...routine, startDate: '2099-01-01' }]
          : [{ date: 'x', routines: [{ routineId: 'r1', routineName: 'P', checks: history }] }],
      ),
    );
    render(<RoutinesPage />);
    await screen.findByTestId('day-progress');

    expect(progress()).toBe('1 de 3 ejercicios completados');
  });

  it('tildar un ejercicio lo guarda y sube el progreso al instante', async () => {
    render(<RoutinesPage />);
    await screen.findByTestId('day-progress');
    fireEvent.click(screen.getByRole('checkbox', { name: 'Marcar Peso muerto' }));

    await waitFor(() => expect(progress()).toBe('2 de 3 ejercicios completados'));
    const call = apiMock.mock.calls.find(
      ([p, o]) => p === '/me/routines/checks' && o?.method === 'POST',
    )!;
    expect(call[1].json).toMatchObject({ routineDayId: 'd1', routineExerciseId: 'e2' });
    expect(typeof call[1].json.clientId).toBe('string');
  });

  it('destildar borra el check y baja el progreso', async () => {
    render(<RoutinesPage />);
    await screen.findByTestId('day-progress');
    fireEvent.click(screen.getByRole('checkbox', { name: 'Desmarcar Sentadilla' }));

    await waitFor(() => expect(progress()).toBe('0 de 3 ejercicios completados'));
    expect(apiMock).toHaveBeenCalledWith('/me/routines/checks/c1', { method: 'DELETE' });
  });

  it('si falla el guardado, revierte y avisa', async () => {
    render(<RoutinesPage />);
    await screen.findByTestId('day-progress');
    apiMock.mockImplementation((path: string, opts?: { method?: string }) =>
      path === '/me/routines/checks' && opts?.method === 'POST'
        ? Promise.reject(new Error('boom'))
        : Promise.resolve([]),
    );
    fireEvent.click(screen.getByRole('checkbox', { name: 'Marcar Peso muerto' }));

    expect((await screen.findByRole('alert')).textContent).toContain('No se pudo guardar');
    expect(progress()).toBe('1 de 3 ejercicios completados');
  });

  it('"Marcar día completo" crea solo los que faltan en un lote', async () => {
    render(<RoutinesPage />);
    await screen.findByTestId('day-progress');
    fireEvent.click(screen.getAllByRole('button', { name: /Marcar día completo/ })[0]!);

    await waitFor(() => expect(progress()).toBe('3 de 3 ejercicios completados'));
    const call = apiMock.mock.calls.find(([p]) => p === '/me/routines/checks/batch')!;
    expect(
      call[1].json.checks.map((c: { routineExerciseId: string }) => c.routineExerciseId),
    ).toEqual(['e2', 'e3']);
    expect(screen.getAllByRole('button', { name: 'Desmarcar día' }).length).toBeGreaterThan(0);
  });

  it('"Ver ejercicio" muestra la ficha con pasos y la recomendación del entrenador', async () => {
    render(<RoutinesPage />);
    await screen.findByTestId('day-progress');
    fireEvent.click(screen.getByRole('button', { name: 'Ver ejercicio Camilla' }));

    const panel = screen.getByRole('complementary', { name: 'Detalle del ejercicio' });
    expect(within(panel).getByRole('heading', { name: 'Camilla' })).toBeTruthy();
    expect(within(panel).getByText('Ajustá el rodillo.')).toBeTruthy();
    expect(within(panel).getByText(/No despegues la cadera/)).toBeTruthy();
    expect(within(panel).getByRole('img').getAttribute('src')).toBe('https://cdn.example/gif.gif');
  });

  it('cambia de día con las pestañas', async () => {
    render(<RoutinesPage />);
    await screen.findByTestId('day-progress');
    fireEvent.click(screen.getByRole('tab', { name: /Día 2 · Empuje/ }));
    expect(progress()).toBe('0 de 1 ejercicios completados');
  });

  it('descarga el PDF de la rutina', async () => {
    apiBlobMock.mockResolvedValue({ blob: new Blob(['%PDF']), filename: 'rutina.pdf' });
    const createUrl = vi.fn(() => 'blob:x');
    URL.createObjectURL = createUrl;
    URL.revokeObjectURL = vi.fn();
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    render(<RoutinesPage />);
    await screen.findByTestId('day-progress');
    fireEvent.click(screen.getByRole('button', { name: /Descargar PDF/ }));

    await waitFor(() => expect(apiBlobMock).toHaveBeenCalledWith('/me/routines/r1/pdf'));
    await waitFor(() => expect(createUrl).toHaveBeenCalled());
    expect(click).toHaveBeenCalled();
    click.mockRestore();
  });

  it('sin rutinas lo explica', async () => {
    apiMock.mockImplementation((path: string) =>
      Promise.resolve(path === '/me/routines' ? [] : []),
    );
    render(<RoutinesPage />);
    expect(await screen.findByText('Todavía no tenés una rutina asignada')).toBeTruthy();
  });
});
