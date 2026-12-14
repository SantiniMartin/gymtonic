import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '../../src/db/prisma.js';
import { exerciseRepository } from '../../src/modules/exercises/exercises.repository.js';
import { disconnectDatabase, resetDatabase } from './helpers/db.js';

const exercise = (externalId: string, name: string, equipment: string) => ({
  externalId,
  name,
  targetMuscles: [],
  bodyParts: [],
  equipments: [equipment],
  secondaryMuscles: [],
  instructions: [],
});

describe('Búsqueda de ejercicios en español contra PostgreSQL', () => {
  beforeEach(async () => {
    await resetDatabase();
    await prisma.exerciseCache.createMany({
      data: [
        exercise('qXTaZnJ', 'barbell full squat', 'barbell'),
        exercise('EIeI8Vf', 'barbell bench press', 'barbell'),
        exercise('slDvUAU', 'dumbbell hammer curl', 'dumbbell'),
      ],
    });
  });

  afterAll(async () => {
    await disconnectDatabase();
  });

  const search = async (params: object) => {
    const { items, total } = await exerciseRepository.searchCached({
      skip: 0,
      take: 10,
      ...params,
    });
    return { ids: items.map((e) => e.externalId), total };
  };

  it('encuentra por palabras en español o en inglés, sin importar tildes', async () => {
    expect((await search({ search: 'press banca' })).ids).toEqual(['EIeI8Vf']);
    expect((await search({ search: 'SENTADÍLLA' })).ids).toEqual(['qXTaZnJ']);
    expect((await search({ search: 'hammer' })).ids).toEqual(['slDvUAU']);
    expect((await search({ search: 'remo' })).total).toBe(0);
  });

  it('ordena por el nombre en español, filtra y pagina', async () => {
    // Curl martillo, Press de banca, Sentadilla.
    expect(await search({})).toEqual({ ids: ['slDvUAU', 'EIeI8Vf', 'qXTaZnJ'], total: 3 });
    expect(await search({ equipment: 'barbell', skip: 1, take: 1 })).toEqual({
      ids: ['qXTaZnJ'],
      total: 2,
    });
  });
});
