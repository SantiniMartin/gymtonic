import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ExerciseDbClient,
  ExerciseDbError,
  parseExternalExercise,
  parseTaxonomyList,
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

describe('parseTaxonomyList', () => {
  it('soporta listas de objetos `{ name }` envueltas en `{ data }` y las ordena sin duplicados', () => {
    const result = parseTaxonomyList({
      success: true,
      data: [{ name: 'Chest' }, { name: 'back' }, { name: 'chest' }],
    });

    expect(result).toEqual(['back', 'chest']);
  });

  it('soporta arreglos directos de strings y rechaza formatos inválidos', () => {
    expect(parseTaxonomyList(['Waist', 'Cardio'])).toEqual(['cardio', 'waist']);
    expect(() => parseTaxonomyList({ data: [123] })).toThrow(ExerciseDbError);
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

  it('usa /exercises cuando solo hay paginación o search', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          success: true,
          metadata: { totalExercises: 42 },
          data: [
            {
              exerciseId: 'EIeI8Vf',
              name: 'barbell bench press',
              targetMuscles: ['pectorals'],
              bodyParts: ['chest'],
              equipments: ['barbell'],
            },
          ],
        }),
        { status: 200 },
      ),
    );

    const res = await client.searchExercises({ search: 'bench', offset: 20, limit: 10 });

    expect(fetchMock).toHaveBeenCalledOnce();
    const calledUrl = new URL(String(fetchMock.mock.calls[0]![0]));
    expect(calledUrl.pathname).toBe('/api/v1/exercises');
    expect(calledUrl.searchParams.get('search')).toBe('bench');
    expect(calledUrl.searchParams.get('offset')).toBe('20');
    expect(calledUrl.searchParams.get('limit')).toBe('10');
    expect(res.total).toBe(42);
    expect(res.items[0]?.externalId).toBe('EIeI8Vf');
  });

  it('usa /exercises/filter cuando se filtra por bodyPart, equipment o target', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          success: true,
          metadata: { totalExercises: 1 },
          data: [{ exerciseId: 'EIeI8Vf', name: 'barbell bench press' }],
        }),
        { status: 200 },
      ),
    );

    await client.searchExercises({
      bodyPart: 'chest',
      equipment: 'barbell',
      target: 'pectorals',
      offset: 0,
      limit: 20,
    });

    const calledUrl = new URL(String(fetchMock.mock.calls[0]![0]));
    expect(calledUrl.pathname).toBe('/api/v1/exercises/filter');
    expect(calledUrl.searchParams.get('bodyParts')).toBe('chest');
    expect(calledUrl.searchParams.get('equipment')).toBe('barbell');
    expect(calledUrl.searchParams.get('muscles')).toBe('pectorals');
  });

  it('getExerciseById devuelve null en 404 y lanza ExerciseDbError en 503 o fallo de red', async () => {
    fetchMock.mockResolvedValueOnce(new Response('Not found', { status: 404 }));
    await expect(client.getExerciseById('inexistente')).resolves.toBeNull();

    fetchMock.mockResolvedValueOnce(new Response('Unavailable', { status: 503 }));
    await expect(client.getExerciseById('EIeI8Vf')).rejects.toBeInstanceOf(ExerciseDbError);

    fetchMock.mockRejectedValueOnce(new TypeError('fetch failed'));
    await expect(client.getExerciseById('EIeI8Vf')).rejects.toBeInstanceOf(ExerciseDbError);
  });

  it('getFilters consulta bodyparts, equipments y muscles en paralelo', async () => {
    fetchMock
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ data: [{ name: 'chest' }] }), { status: 200 }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ data: [{ name: 'barbell' }] }), { status: 200 }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ data: [{ name: 'pectorals' }] }), { status: 200 }),
      );

    const filters = await client.getFilters();

    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(filters).toEqual({
      bodyParts: ['chest'],
      equipments: ['barbell'],
      targetMuscles: ['pectorals'],
    });
  });
});
