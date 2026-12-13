import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ExerciseDbClient,
  ExerciseDbError,
  parseExternalExercise,
} from '../../../../src/modules/exercises/exercisedb.client.js';

describe('parseExternalExercise', () => {
  it('valida y normaliza un ejercicio válido de ExerciseDB v1', () => {
    const parsed = parseExternalExercise({
      exerciseId: ' EIeI8Vf ',
      name: ' barbell bench press ',
      gifUrl: ' https://static.exercisedb.dev/media/EIeI8Vf.gif ',
      targetMuscles: ['Pectorals', 'pectorals'],
      bodyParts: ['Chest'],
      equipments: ['Barbell'],
      secondaryMuscles: ['Triceps'],
      instructions: ['Step:1 Acostate en el banco.'],
    });

    expect(parsed).toEqual({
      externalId: 'EIeI8Vf',
      name: 'barbell bench press',
      gifUrl: 'https://static.exercisedb.dev/media/EIeI8Vf.gif',
      targetMuscles: ['pectorals'],
      bodyParts: ['chest'],
      equipments: ['barbell'],
      secondaryMuscles: ['triceps'],
      instructions: ['Step:1 Acostate en el banco.'],
    });
  });

  it('acepta `id` y campos singulares como variante alternativa', () => {
    const parsed = parseExternalExercise({
      id: '0001',
      name: 'push-up',
      target: 'Pectorals',
      bodyPart: 'Chest',
      equipment: 'Body Weight',
    });

    expect(parsed.externalId).toBe('0001');
    expect(parsed.targetMuscles).toEqual(['pectorals']);
    expect(parsed.bodyParts).toEqual(['chest']);
    expect(parsed.equipments).toEqual(['body weight']);
    expect(parsed.gifUrl).toBeNull();
  });

  it.each([
    null,
    'texto',
    {},
    { exerciseId: '', name: 'bench' },
    { exerciseId: 'EIeI8Vf', name: '   ' },
  ])('rechaza respuestas malformadas antes de guardarlas: %j', (raw) => {
    expect(() => parseExternalExercise(raw)).toThrow(ExerciseDbError);
  });
});

describe('ExerciseDbClient', () => {
  const fetchMock = vi.fn<typeof fetch>();
  const client = new ExerciseDbClient('https://exercisedb.example/api/v1', 5000);

  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock);
    fetchMock.mockReset();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const page = (meta: object) =>
    new Response(
      JSON.stringify({
        success: true,
        meta,
        data: [{ exerciseId: 'EIeI8Vf', name: 'barbell bench press' }],
      }),
      { status: 200 },
    );

  it('listExercises pide 25 por cursor y devuelve el total y el siguiente cursor', async () => {
    fetchMock.mockResolvedValueOnce(page({ total: 1500, hasNextPage: true, nextCursor: 'abc' }));

    const res = await client.listExercises('EIeI8Vf');

    const calledUrl = new URL(String(fetchMock.mock.calls[0]![0]));
    expect(calledUrl.pathname).toBe('/api/v1/exercises');
    expect(calledUrl.searchParams.get('limit')).toBe('25');
    expect(calledUrl.searchParams.get('after')).toBe('EIeI8Vf');
    expect(res).toMatchObject({ total: 1500, nextCursor: 'abc' });
    expect(res.items[0]?.externalId).toBe('EIeI8Vf');
  });

  it('en la última página no hay cursor, y sin `after` no lo envía', async () => {
    fetchMock.mockResolvedValueOnce(page({ total: 1, hasNextPage: false, nextCursor: 'abc' }));

    const res = await client.listExercises();

    const calledUrl = new URL(String(fetchMock.mock.calls[0]![0]));
    expect(calledUrl.searchParams.has('after')).toBe(false);
    expect(res.nextCursor).toBeNull();
  });

  it('getExerciseById devuelve null en 404 y lanza ExerciseDbError en 503 o fallo de red', async () => {
    fetchMock.mockResolvedValueOnce(new Response('Not found', { status: 404 }));
    await expect(client.getExerciseById('inexistente')).resolves.toBeNull();

    fetchMock.mockResolvedValueOnce(new Response('Unavailable', { status: 503 }));
    await expect(client.getExerciseById('EIeI8Vf')).rejects.toBeInstanceOf(ExerciseDbError);

    fetchMock.mockRejectedValueOnce(new TypeError('fetch failed'));
    await expect(client.getExerciseById('EIeI8Vf')).rejects.toBeInstanceOf(ExerciseDbError);
  });
});
