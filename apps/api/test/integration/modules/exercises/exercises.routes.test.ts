import type { ExerciseCache, Role } from '@prisma/client';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../../../src/app.js';
import { EXERCISES_CONFIG } from '../../../../src/config/exercises.js';
import { signAccessToken } from '../../../../src/lib/jwt.js';
import {
  ExerciseDbError,
  exerciseDbClient,
  type ExternalExercise,
} from '../../../../src/modules/exercises/exercisedb.client.js';
import { exerciseService } from '../../../../src/modules/exercises/exercises.service.js';
import { memberRepository } from '../../../../src/modules/members/members.repository.js';

const cacheStore = new Map<string, ExerciseCache>();

vi.mock('../../../../src/modules/members/members.repository.js', () => ({
  memberRepository: {
    findOnboardingStatus: vi.fn(),
  },
}));

vi.mock('../../../../src/modules/exercises/exercisedb.client.js', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('../../../../src/modules/exercises/exercisedb.client.js')>();
  return {
    ...actual,
    exerciseDbClient: {
      searchExercises: vi.fn(),
      getExerciseById: vi.fn(),
      getFilters: vi.fn(),
    },
  };
});

vi.mock('../../../../src/modules/exercises/exercises.repository.js', () => ({
  exerciseRepository: {
    findByExternalId: vi.fn(async (id: string) => cacheStore.get(id) ?? null),
    upsert: vi.fn(async (ex: ExternalExercise, fetchedAt = new Date()) => {
      const saved: ExerciseCache = {
        externalId: ex.externalId,
        name: ex.name,
        gifUrl: ex.gifUrl,
        targetMuscles: ex.targetMuscles,
        bodyParts: ex.bodyParts,
        equipments: ex.equipments,
        secondaryMuscles: ex.secondaryMuscles,
        instructions: ex.instructions,
        fetchedAt,
      };
      cacheStore.set(ex.externalId, saved);
      return saved;
    }),
    upsertMany: vi.fn(async (items: ExternalExercise[], fetchedAt = new Date()) => {
      return items.map((ex) => {
        const saved: ExerciseCache = {
          externalId: ex.externalId,
          name: ex.name,
          gifUrl: ex.gifUrl,
          targetMuscles: ex.targetMuscles,
          bodyParts: ex.bodyParts,
          equipments: ex.equipments,
          secondaryMuscles: ex.secondaryMuscles,
          instructions: ex.instructions,
          fetchedAt,
        };
        cacheStore.set(ex.externalId, saved);
        return saved;
      });
    }),
    searchCached: vi.fn(
      async (params: {
        search?: string;
        bodyPart?: string;
        equipment?: string;
        target?: string;
        skip: number;
        take: number;
      }) => {
        const filtered = [...cacheStore.values()]
          .filter((item) => {
            if (params.search && !item.name.toLowerCase().includes(params.search.toLowerCase())) {
              return false;
            }
            if (params.bodyPart && !item.bodyParts.includes(params.bodyPart)) return false;
            if (params.equipment && !item.equipments.includes(params.equipment)) return false;
            if (params.target && !item.targetMuscles.includes(params.target)) return false;
            return true;
          })
          .sort((a, b) => a.name.localeCompare(b.name));

        return {
          items: filtered.slice(params.skip, params.skip + params.take),
          total: filtered.length,
        };
      },
    ),
    getDistinctFiltersFromCache: vi.fn(async () => {
      const bodyParts = new Set<string>();
      const equipments = new Set<string>();
      const targetMuscles = new Set<string>();
      for (const row of cacheStore.values()) {
        row.bodyParts.forEach((v) => bodyParts.add(v));
        row.equipments.forEach((v) => equipments.add(v));
        row.targetMuscles.forEach((v) => targetMuscles.add(v));
      }
      return {
        bodyParts: [...bodyParts].sort(),
        equipments: [...equipments].sort(),
        targetMuscles: [...targetMuscles].sort(),
      };
    }),
  },
}));

const USER_ID = '9a8b7c6d-1d2a-4c3b-9e8f-0a1b2c3d4e5f';

function bearer(role: Role = 'TRAINER'): string {
  return `Bearer ${signAccessToken({ id: USER_ID, role })}`;
}

const benchPress: ExternalExercise = {
  externalId: 'EIeI8Vf',
  name: 'barbell bench press',
  gifUrl: 'https://static.exercisedb.dev/media/EIeI8Vf.gif',
  targetMuscles: ['pectorals'],
  bodyParts: ['chest'],
  equipments: ['barbell'],
  secondaryMuscles: ['triceps'],
  instructions: ['Step:1 Acostate en el banco.'],
};

const latPulldown: ExternalExercise = {
  externalId: '4dF3kQp',
  name: 'cable lat pulldown',
  gifUrl: 'https://static.exercisedb.dev/media/4dF3kQp.gif',
  targetMuscles: ['lats'],
  bodyParts: ['back'],
  equipments: ['cable'],
  secondaryMuscles: ['biceps'],
  instructions: ['Step:1 Traccioná la barra al pecho.'],
};

const app = createApp();

beforeEach(() => {
  vi.clearAllMocks();
  cacheStore.clear();
  exerciseService.clearFiltersCache();
  vi.mocked(memberRepository.findOnboardingStatus).mockResolvedValue({
    onboardingCompleted: true,
  });
});

describe('GET /api/exercises', () => {
  it('sin token responde 401', async () => {
    const res = await request(app).get('/api/exercises');
    expect(res.status).toBe(401);
  });

  it('bloquea a un alumno sin onboarding con 403 ONBOARDING_REQUIRED', async () => {
    vi.mocked(memberRepository.findOnboardingStatus).mockResolvedValue({
      onboardingCompleted: false,
    });

    const res = await request(app).get('/api/exercises').set('Authorization', bearer('MEMBER'));

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('ONBOARDING_REQUIRED');
  });

  it('hace proxy a ExerciseDB, guarda en ExerciseCache y si ExerciseDB cae responde desde caché', async () => {
    vi.mocked(exerciseDbClient.searchExercises).mockResolvedValueOnce({
      items: [benchPress, latPulldown],
      total: 2,
    });

    // 1) Primera búsqueda: ExerciseDB responde OK → persiste en ExerciseCache
    const onlineRes = await request(app)
      .get('/api/exercises?page=1&pageSize=10')
      .set('Authorization', bearer('TRAINER'));

    expect(onlineRes.status).toBe(200);
    expect(onlineRes.body.total).toBe(2);
    expect(cacheStore.size).toBe(2);

    // 2) ExerciseDB cae → la búsqueda filtrada responde desde ExerciseCache
    vi.mocked(exerciseDbClient.searchExercises).mockRejectedValueOnce(
      new ExerciseDbError('ExerciseDB caído', 503),
    );

    const offlineRes = await request(app)
      .get('/api/exercises?bodyPart=CHEST&equipment=barbell')
      .set('Authorization', bearer('MEMBER'));

    expect(offlineRes.status).toBe(200);
    expect(offlineRes.body.total).toBe(1);
    expect(offlineRes.body.items[0].externalId).toBe('EIeI8Vf');
  });
});

describe('GET /api/exercises/filters', () => {
  it('devuelve las listas de filtros desde ExerciseDB y cae a caché si ExerciseDB falla', async () => {
    cacheStore.set(benchPress.externalId, { ...benchPress, fetchedAt: new Date() });
    cacheStore.set(latPulldown.externalId, { ...latPulldown, fetchedAt: new Date() });

    vi.mocked(exerciseDbClient.getFilters).mockRejectedValueOnce(
      new ExerciseDbError('Connection refused'),
    );

    const fallbackRes = await request(app)
      .get('/api/exercises/filters')
      .set('Authorization', bearer('TRAINER'));

    expect(fallbackRes.status).toBe(200);
    expect(fallbackRes.body).toEqual({
      bodyParts: ['back', 'chest'],
      equipments: ['barbell', 'cable'],
      targetMuscles: ['lats', 'pectorals'],
    });
  });
});

describe('GET /api/exercises/:externalId', () => {
  it('usa caché fresca, refresca si expiró el TTL y cae a caché si ExerciseDB está caído', async () => {
    // 1) Miss inicial: consulta ExerciseDB y hace upsert
    vi.mocked(exerciseDbClient.getExerciseById).mockResolvedValueOnce(benchPress);

    const firstRes = await request(app)
      .get('/api/exercises/EIeI8Vf')
      .set('Authorization', bearer('TRAINER'));

    expect(firstRes.status).toBe(200);
    expect(firstRes.body.name).toBe('barbell bench press');
    expect(exerciseDbClient.getExerciseById).toHaveBeenCalledTimes(1);

    // 2) Caché vigente: NO vuelve a llamar a ExerciseDB
    const cachedRes = await request(app)
      .get('/api/exercises/EIeI8Vf')
      .set('Authorization', bearer('MEMBER'));

    expect(cachedRes.status).toBe(200);
    expect(exerciseDbClient.getExerciseById).toHaveBeenCalledTimes(1);

    // 3) Envejecemos `fetchedAt` y simulamos caída de ExerciseDB → responde desde la caché vieja
    const expiredDate = new Date(Date.now() - EXERCISES_CONFIG.CACHE_TTL_MS - 10_000);
    cacheStore.set('EIeI8Vf', { ...cacheStore.get('EIeI8Vf')!, fetchedAt: expiredDate });
    vi.mocked(exerciseDbClient.getExerciseById).mockRejectedValueOnce(
      new ExerciseDbError('Timeout'),
    );

    const fallbackRes = await request(app)
      .get('/api/exercises/EIeI8Vf')
      .set('Authorization', bearer('MEMBER'));

    expect(fallbackRes.status).toBe(200);
    expect(fallbackRes.body.externalId).toBe('EIeI8Vf');
    expect(exerciseDbClient.getExerciseById).toHaveBeenCalledTimes(2);
  });

  it('responde 404 cuando el ejercicio no existe en caché ni en ExerciseDB', async () => {
    vi.mocked(exerciseDbClient.getExerciseById).mockResolvedValueOnce(null);

    const res = await request(app)
      .get('/api/exercises/no-existe')
      .set('Authorization', bearer('TRAINER'));

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });
});
