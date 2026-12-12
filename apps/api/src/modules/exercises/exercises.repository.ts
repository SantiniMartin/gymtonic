import type { ExerciseCache, Prisma } from '@prisma/client';
import { prisma } from '../../db/prisma.js';
import type { ExternalExercise } from './exercisedb.client.js';

/** Valores de filtro presentes en el catálogo. */
export interface ExerciseFilters {
  bodyParts: string[];
  equipments: string[];
  targetMuscles: string[];
}

export interface SearchCachedExercisesParams {
  search?: string;
  bodyPart?: string;
  equipment?: string;
  target?: string;
  skip: number;
  take: number;
}

function toCachePayload(exercise: ExternalExercise, fetchedAt: Date) {
  return {
    name: exercise.name,
    gifUrl: exercise.gifUrl,
    targetMuscles: exercise.targetMuscles,
    bodyParts: exercise.bodyParts,
    equipments: exercise.equipments,
    secondaryMuscles: exercise.secondaryMuscles,
    instructions: exercise.instructions,
    fetchedAt,
  };
}

export class ExerciseRepository {
  findByExternalId(externalId: string): Promise<ExerciseCache | null> {
    return prisma.exerciseCache.findUnique({ where: { externalId } });
  }

  count(): Promise<number> {
    return prisma.exerciseCache.count();
  }

  upsert(exercise: ExternalExercise, fetchedAt = new Date()): Promise<ExerciseCache> {
    const payload = toCachePayload(exercise, fetchedAt);
    return prisma.exerciseCache.upsert({
      where: { externalId: exercise.externalId },
      create: { externalId: exercise.externalId, ...payload },
      update: payload,
    });
  }

  async upsertMany(
    exercises: ExternalExercise[],
    fetchedAt = new Date(),
  ): Promise<ExerciseCache[]> {
    if (exercises.length === 0) return [];

    return prisma.$transaction(
      exercises.map((exercise) => {
        const payload = toCachePayload(exercise, fetchedAt);
        return prisma.exerciseCache.upsert({
          where: { externalId: exercise.externalId },
          create: { externalId: exercise.externalId, ...payload },
          update: payload,
        });
      }),
    );
  }

  async searchCached(
    params: SearchCachedExercisesParams,
  ): Promise<{ items: ExerciseCache[]; total: number }> {
    const where: Prisma.ExerciseCacheWhereInput = {
      ...(params.search && {
        name: { contains: params.search, mode: 'insensitive' },
      }),
      ...(params.bodyPart && {
        bodyParts: { has: params.bodyPart },
      }),
      ...(params.equipment && {
        equipments: { has: params.equipment },
      }),
      ...(params.target && {
        targetMuscles: { has: params.target },
      }),
    };

    const [items, total] = await prisma.$transaction([
      prisma.exerciseCache.findMany({
        where,
        orderBy: [{ name: 'asc' }, { externalId: 'asc' }],
        skip: params.skip,
        take: params.take,
      }),
      prisma.exerciseCache.count({ where }),
    ]);

    return { items, total };
  }

  async getDistinctFiltersFromCache(): Promise<ExerciseFilters> {
    const rows = await prisma.exerciseCache.findMany({
      select: {
        bodyParts: true,
        equipments: true,
        targetMuscles: true,
      },
    });

    const bodyParts = new Set<string>();
    const equipments = new Set<string>();
    const targetMuscles = new Set<string>();

    for (const row of rows) {
      for (const bp of row.bodyParts) bodyParts.add(bp);
      for (const eq of row.equipments) equipments.add(eq);
      for (const tm of row.targetMuscles) targetMuscles.add(tm);
    }

    return {
      bodyParts: [...bodyParts].sort((a, b) => a.localeCompare(b)),
      equipments: [...equipments].sort((a, b) => a.localeCompare(b)),
      targetMuscles: [...targetMuscles].sort((a, b) => a.localeCompare(b)),
    };
  }
}

export const exerciseRepository = new ExerciseRepository();
