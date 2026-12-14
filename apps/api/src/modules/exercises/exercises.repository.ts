import type { ExerciseCache, Prisma } from '@prisma/client';
import { prisma } from '../../db/prisma.js';
import type { ExternalExercise } from './exercisedb.client.js';
import { translateName } from './i18n/translate.js';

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

/** Sin mayúsculas ni tildes, para que "biceps" encuentre "Bíceps". */
const normalize = (text: string): string =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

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

  /**
   * El nombre en español no está en la base, así que la búsqueda y el orden se resuelven acá:
   * primero los ids y nombres que pasan los filtros (el catálogo son ~1500) y después la página.
   * La búsqueda acepta español o inglés: cada palabra tiene que estar en el nombre.
   */
  async searchCached(
    params: SearchCachedExercisesParams,
  ): Promise<{ items: ExerciseCache[]; total: number }> {
    const where: Prisma.ExerciseCacheWhereInput = {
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

    const rows = await prisma.exerciseCache.findMany({
      where,
      select: { externalId: true, name: true },
    });
    const words = normalize(params.search ?? '')
      .split(/\s+/)
      .filter(Boolean);
    const matches = (name: string) => words.every((word) => normalize(name).includes(word));

    const found = rows
      .map((row) => ({ ...row, translated: translateName(row.externalId, row.name) }))
      .filter((row) => matches(row.translated) || matches(row.name))
      .sort(
        (a, b) =>
          a.translated.localeCompare(b.translated, 'es') ||
          a.externalId.localeCompare(b.externalId),
      );
    const ids = found.slice(params.skip, params.skip + params.take).map((row) => row.externalId);

    const page = await prisma.exerciseCache.findMany({ where: { externalId: { in: ids } } });
    const byId = new Map(page.map((exercise) => [exercise.externalId, exercise]));

    return { items: ids.flatMap((id) => byId.get(id) ?? []), total: found.length };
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
