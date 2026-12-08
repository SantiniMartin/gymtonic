import crypto from 'node:crypto';
import type { ExerciseCache, Role } from '@prisma/client';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../../../src/app.js';
import { CACHE_CONTROL } from '../../../../src/lib/http-cache.js';
import { signAccessToken } from '../../../../src/lib/jwt.js';
import { exerciseDbClient } from '../../../../src/modules/exercises/exercisedb.client.js';
import { exerciseService } from '../../../../src/modules/exercises/exercises.service.js';
import { memberRepository } from '../../../../src/modules/members/members.repository.js';
import {
  routineRepository,
  type BatchCheckInsertItem,
  type CheckWithRelations,
} from '../../../../src/modules/routines/routines.repository.js';

const MEMBER_ID = '9a8b7c6d-1d2a-4c3b-9e8f-0a1b2c3d4e5f';
const ROUTINE_ID = '7e6d5c4b-1d2a-4c3b-9e8f-0a1b2c3d4e5f';
const DAY_ID = '2b3c4d5e-1d2a-4c3b-9e8f-0a1b2c3d4e5f';
const EX_1_ID = '8c9d0e1f-1d2a-4c3b-9e8f-0a1b2c3d4e5f';
const EX_2_ID = '5f4e3d2c-1d2a-4c3b-9e8f-0a1b2c3d4e5f';

const checksStore = new Map<string, CheckWithRelations>();
const exerciseCacheStore = new Map<string, ExerciseCache>();

const cachedSquat: ExerciseCache = {
  externalId: '1gF7hJk',
  name: 'barbell full squat',
  gifUrl: 'https://static.exercisedb.dev/media/1gF7hJk.gif',
  targetMuscles: ['quads'],
  bodyParts: ['upper legs'],
  equipments: ['barbell'],
  secondaryMuscles: ['glutes'],
  instructions: ['Step:1 Descendé controlado.'],
  fetchedAt: new Date(),
};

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
    findByExternalId: vi.fn(async (id: string) => exerciseCacheStore.get(id) ?? null),
    upsert: vi.fn(),
    upsertMany: vi.fn(async () => [...exerciseCacheStore.values()]),
    searchCached: vi.fn(async () => ({
      items: [...exerciseCacheStore.values()],
      total: exerciseCacheStore.size,
    })),
    getDistinctFiltersFromCache: vi.fn(async () => ({
      bodyParts: ['upper legs'],
      equipments: ['barbell'],
      targetMuscles: ['quads'],
    })),
  },
}));

vi.mock('../../../../src/modules/routines/routines.repository.js', () => ({
  routineRepository: {
    findActiveByMember: vi.fn(),
    findOwned: vi.fn(),
    findChecks: vi.fn(),
    findChecksByClientIds: vi.fn(async (memberId: string, clientIds: string[]) => {
      const found: CheckWithRelations[] = [];
      for (const clientId of clientIds) {
        const record = checksStore.get(`${memberId}|${clientId}`);
        if (record) found.push(record);
      }
      return found;
    }),
    findDaysOwnedByIds: vi.fn(async (_memberId: string, dayIds: string[]) =>
      dayIds.filter((id) => id === DAY_ID).map((id) => ({ id })),
    ),
    findExercisesByIds: vi.fn(async (exerciseIds: string[]) =>
      exerciseIds
        .filter((id) => id === EX_1_ID || id === EX_2_ID)
        .map((id) => ({ id, routineDayId: DAY_ID })),
    ),
    createChecksBatch: vi.fn(async (memberId: string, items: BatchCheckInsertItem[]) => {
      let createdCount = 0;
      const result: CheckWithRelations[] = [];

      for (const item of items) {
        const key = `${memberId}|${item.clientId}`;
        const existing = checksStore.get(key);
        if (existing) {
          result.push(existing);
          continue;
        }
        const created = {
          id: crypto.randomUUID(),
          memberId,
          routineDayId: item.routineDayId,
          routineExerciseId: item.routineExerciseId,
          clientId: item.clientId,
          completedAt: item.completedAt ?? new Date('2026-12-07T19:00:00.000Z'),
          routineDay: {
            id: DAY_ID,
            title: 'Piernas',
            routine: { id: ROUTINE_ID, name: 'Fuerza' },
          },
          routineExercise: item.routineExerciseId
            ? {
                id: item.routineExerciseId,
                exercise: cachedSquat,
              }
            : null,
        } as unknown as CheckWithRelations;

        checksStore.set(key, created);
        result.push(created);
        createdCount += 1;
      }

      return { createdCount, checks: result };
    }),
  },
}));

function makeRoutine(name = 'Fuerza') {
  return {
    id: ROUTINE_ID,
    name,
    description: 'Plan mensual',
    trainerId: 'trainer-1',
    memberId: MEMBER_ID,
    startDate: new Date('2026-12-01T00:00:00.000Z'),
    endDate: null,
    active: true,
    createdAt: new Date('2026-12-01T10:00:00.000Z'),
    updatedAt: new Date('2026-12-01T10:00:00.000Z'),
    days: [
      {
        id: DAY_ID,
        routineId: ROUTINE_ID,
        order: 1,
        dayOfWeek: 1,
        title: 'Piernas',
        exercises: [
          {
            id: EX_1_ID,
            routineDayId: DAY_ID,
            exerciseExternalId: '1gF7hJk',
            order: 1,
            sets: 4,
            reps: '8',
            restSec: 120,
            weightKg: { toNumber: () => 80 },
            notes: null,
            exercise: cachedSquat,
          },
        ],
      },
    ],
  };
}

function bearer(role: Role = 'MEMBER'): string {
  return `Bearer ${signAccessToken({ id: MEMBER_ID, role })}`;
}

const app = createApp();

beforeEach(() => {
  vi.clearAllMocks();
  checksStore.clear();
  exerciseCacheStore.clear();
  exerciseCacheStore.set(cachedSquat.externalId, cachedSquat);
  exerciseService.clearFiltersCache();
  vi.mocked(memberRepository.findOnboardingStatus).mockResolvedValue({
    onboardingCompleted: true,
  });
});

describe('POST /api/me/routines/checks/batch', () => {
  const batchPayload = {
    checks: [
      {
        clientId: 'offline-chk-1',
        routineDayId: DAY_ID,
        routineExerciseId: EX_1_ID,
        completedAt: '2026-12-07T18:15:00.000Z',
      },
      {
        clientId: 'offline-chk-2',
        routineDayId: DAY_ID,
        routineExerciseId: EX_2_ID,
        completedAt: '2026-12-07T18:30:00.000Z',
      },
      {
        clientId: 'offline-chk-day',
        routineDayId: DAY_ID,
      },
    ],
  };

  it('requiere autenticación, rol MEMBER y onboarding completado', async () => {
    const unauth = await request(app).post('/api/me/routines/checks/batch').send(batchPayload);
    expect(unauth.status).toBe(401);

    const wrongRole = await request(app)
      .post('/api/me/routines/checks/batch')
      .set('Authorization', bearer('TRAINER'))
      .send(batchPayload);
    expect(wrongRole.status).toBe(403);

    vi.mocked(memberRepository.findOnboardingStatus).mockResolvedValueOnce({
      onboardingCompleted: false,
    });
    const noOnboarding = await request(app)
      .post('/api/me/routines/checks/batch')
      .set('Authorization', bearer('MEMBER'))
      .send(batchPayload);
    expect(noOnboarding.status).toBe(403);
    expect(noOnboarding.body.error.code).toBe('ONBOARDING_REQUIRED');
  });

  it('sincroniza el lote y reenviar el mismo lote no duplica checks', async () => {
    // 1) Primer envío del lote offline → crea los 3 checks (201)
    const firstRes = await request(app)
      .post('/api/me/routines/checks/batch')
      .set('Authorization', bearer())
      .send(batchPayload);

    expect(firstRes.status).toBe(201);
    expect(firstRes.body.createdCount).toBe(3);
    expect(firstRes.body.existingCount).toBe(0);
    expect(firstRes.body.items).toHaveLength(3);
    expect(checksStore.size).toBe(3);

    // 2) Reenvío exacto del mismo lote (reintento de red de la PWA) → 200 sin duplicar nada
    const replayRes = await request(app)
      .post('/api/me/routines/checks/batch')
      .set('Authorization', bearer())
      .send(batchPayload);

    expect(replayRes.status).toBe(200);
    expect(replayRes.body.createdCount).toBe(0);
    expect(replayRes.body.existingCount).toBe(3);
    expect(replayRes.body.items.map((i: { id: string }) => i.id)).toEqual(
      firstRes.body.items.map((i: { id: string }) => i.id),
    );
    expect(checksStore.size).toBe(3);

    // 3) Lote parcial (2 ya existentes + 1 nuevo) → 201 creando únicamente el nuevo
    const mixedRes = await request(app)
      .post('/api/me/routines/checks/batch')
      .set('Authorization', bearer())
      .send({
        checks: [
          batchPayload.checks[0],
          batchPayload.checks[1],
          { clientId: 'offline-chk-4', routineDayId: DAY_ID },
        ],
      });

    expect(mixedRes.status).toBe(201);
    expect(mixedRes.body.createdCount).toBe(1);
    expect(mixedRes.body.existingCount).toBe(2);
    expect(checksStore.size).toBe(4);
  });
});

describe('Headers ETag y Cache-Control en rutinas y ejercicios', () => {
  it('GET /api/me/routines devuelve ETag + Cache-Control y responde 304 con If-None-Match', async () => {
    vi.mocked(routineRepository.findActiveByMember).mockResolvedValue([makeRoutine()] as never);

    const first = await request(app).get('/api/me/routines').set('Authorization', bearer());

    expect(first.status).toBe(200);
    expect(first.headers['cache-control']).toBe(CACHE_CONTROL.ROUTINES);
    expect(first.headers.etag).toBeDefined();
    expect(first.headers.vary).toContain('Authorization');

    // Mismo contenido → 304 Not Modified sin cuerpo
    const notModified = await request(app)
      .get('/api/me/routines')
      .set('Authorization', bearer())
      .set('If-None-Match', first.headers.etag!);

    expect(notModified.status).toBe(304);
    expect(notModified.text).toBe('');

    // Cuando el entrenador modifica la rutina, cambia el ETag y devuelve 200 con los datos nuevos
    vi.mocked(routineRepository.findActiveByMember).mockResolvedValue([
      makeRoutine('Fuerza v2'),
    ] as never);

    const updated = await request(app)
      .get('/api/me/routines')
      .set('Authorization', bearer())
      .set('If-None-Match', first.headers.etag!);

    expect(updated.status).toBe(200);
    expect(updated.headers.etag).not.toBe(first.headers.etag);
    expect(updated.body[0].name).toBe('Fuerza v2');
  });

  it('GET /api/exercises/:externalId y /filters devuelven ETag + Cache-Control y soportan 304', async () => {
    vi.mocked(exerciseDbClient.getFilters).mockResolvedValue({
      bodyParts: ['upper legs'],
      equipments: ['barbell'],
      targetMuscles: ['quads'],
    });

    const exRes = await request(app).get('/api/exercises/1gF7hJk').set('Authorization', bearer());

    expect(exRes.status).toBe(200);
    expect(exRes.headers['cache-control']).toBe(CACHE_CONTROL.EXERCISES);
    expect(exRes.headers.etag).toBeDefined();

    const ex304 = await request(app)
      .get('/api/exercises/1gF7hJk')
      .set('Authorization', bearer())
      .set('If-None-Match', exRes.headers.etag!);

    expect(ex304.status).toBe(304);

    const filtersRes = await request(app)
      .get('/api/exercises/filters')
      .set('Authorization', bearer());

    expect(filtersRes.status).toBe(200);
    expect(filtersRes.headers['cache-control']).toBe(CACHE_CONTROL.EXERCISES);
    expect(filtersRes.headers.etag).toBeDefined();
  });
});
