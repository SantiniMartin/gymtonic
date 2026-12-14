import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ExerciseCatalog } from '@/components/exercises/ExerciseCatalog';
import { api } from '@/lib/api';
import { EMPTY_QUERY, exercisesPath } from '@/lib/exercises';

vi.mock('@/lib/api', () => ({
  api: vi.fn(),
  describeApiError: (_: unknown, fallback: string) => fallback,
}));

const mockApi = vi.mocked(api);

const exercise = (externalId: string, name: string, originalName: string | null = null) => ({
  externalId,
  name,
  originalName,
  gifUrl: `https://static.exercisedb.dev/media/${externalId}.gif`,
  targetMuscles: ['quads'],
  bodyParts: ['upper legs'],
  equipments: ['barbell'],
  secondaryMuscles: ['glutes'],
  instructions: ['Step:1 Stand tall.'],
});

let items = [
  exercise('qXTaZnJ', 'Sentadilla completa con barra', 'barbell full squat'),
  exercise('abc123', 'sled leg press'),
];

beforeEach(() => {
  items = [
    exercise('qXTaZnJ', 'Sentadilla completa con barra', 'barbell full squat'),
    exercise('abc123', 'sled leg press'),
  ];
  mockApi.mockReset();
  mockApi.mockImplementation((path: string) =>
    Promise.resolve(
      (path === '/exercises/filters'
        ? { bodyParts: ['upper legs'], equipments: ['barbell'], targetMuscles: ['quads'] }
        : { items, total: items.length ? 14 : 0, page: 1, pageSize: 6 }) as never,
    ),
  );
  // Ancho de escritorio: la ficha se ve en la columna derecha.
  window.matchMedia = vi.fn().mockReturnValue({ matches: true }) as never;
});

afterEach(cleanup);

const panel = () => within(screen.getByRole('complementary', { name: 'Detalle del ejercicio' }));

describe('exercisesPath', () => {
  it('omite los filtros vacíos y codifica los valores', () => {
    expect(exercisesPath(EMPTY_QUERY)).toBe('/exercises?page=1&pageSize=6');
    expect(exercisesPath({ ...EMPTY_QUERY, search: 'leg curl', bodyPart: 'upper legs' })).toBe(
      '/exercises?search=leg+curl&bodyPart=upper+legs&page=1&pageSize=6',
    );
  });
});

describe('ExerciseCatalog', () => {
  it('lista los ejercicios y muestra la ficha del primero en español', async () => {
    render(<ExerciseCatalog />);

    await screen.findByRole('list', { name: 'Ejercicios' });
    expect(panel().getByRole('heading', { name: 'Sentadilla completa con barra' })).toBeTruthy();
    expect(panel().getByText('Barbell full squat')).toBeTruthy();
    expect(panel().getByText('Glúteos')).toBeTruthy();
    expect(screen.getByText('Mostrando 1–6 de 14')).toBeTruthy();
  });

  it('cambia la ficha al elegir otra tarjeta', async () => {
    render(<ExerciseCatalog />);
    const list = await screen.findByRole('list', { name: 'Ejercicios' });

    fireEvent.click(within(list).getByRole('button', { name: /sled leg press/i }));

    expect(panel().getByRole('heading', { name: 'sled leg press' })).toBeTruthy();
    expect(panel().getByText('Stand tall.')).toBeTruthy();
  });

  it('consulta la API con los filtros, la búsqueda y la página', async () => {
    render(<ExerciseCatalog />);
    await screen.findByRole('list', { name: 'Ejercicios' });

    // Las opciones llegan de /exercises/filters, traducidas y con el valor original.
    fireEvent.change(screen.getByLabelText('Parte del cuerpo'), {
      target: { value: 'upper legs' },
    });
    await screen.findByRole('list', { name: 'Ejercicios' });
    expect(mockApi).toHaveBeenLastCalledWith('/exercises?bodyPart=upper+legs&page=1&pageSize=6');

    fireEvent.click(screen.getByRole('button', { name: 'Página siguiente' }));
    await screen.findByRole('list', { name: 'Ejercicios' });
    expect(mockApi).toHaveBeenLastCalledWith('/exercises?bodyPart=upper+legs&page=2&pageSize=6');

    fireEvent.change(screen.getByLabelText('Buscar ejercicio'), { target: { value: 'squat' } });
    await vi.waitFor(() =>
      expect(mockApi).toHaveBeenLastCalledWith(
        '/exercises?search=squat&bodyPart=upper+legs&page=1&pageSize=6',
      ),
    );
  });

  it('muestra el estado vacío', async () => {
    items = [];
    render(<ExerciseCatalog />);

    expect(await screen.findByText('No encontramos ejercicios')).toBeTruthy();
  });

  it('permite reintentar tras un error', async () => {
    mockApi.mockImplementation(() => Promise.reject(new Error('caído')));
    render(<ExerciseCatalog />);
    const retry = await screen.findByRole('button', { name: 'Reintentar' });

    mockApi.mockImplementation(() =>
      Promise.resolve({ items, total: 2, page: 1, pageSize: 6 } as never),
    );
    fireEvent.click(retry);

    expect(await screen.findByRole('list', { name: 'Ejercicios' })).toBeTruthy();
  });
});
