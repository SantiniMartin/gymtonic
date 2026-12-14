import { beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import type { Role } from '@prisma/client';
import { createApp } from '../../../../src/app.js';
import { signAccessToken } from '../../../../src/lib/jwt.js';
import { memberRepository } from '../../../../src/modules/members/members.repository.js';
import { routineRepository } from '../../../../src/modules/routines/routines.repository.js';

// Reemplazamos los repositories: estos tests prueban HTTP, no la base.
vi.mock('../../../../src/modules/members/members.repository.js', () => ({
  memberRepository: {
    findOnboardingStatus: vi.fn(),
  },
}));

vi.mock('../../../../src/modules/routines/routines.repository.js', () => ({
  routineRepository: {
    findActiveByMember: vi.fn(),
    findOwned: vi.fn(),
    findDayOwned: vi.fn(),
    findExerciseInDay: vi.fn(),
    findCheckByClientId: vi.fn(),
    createCheck: vi.fn(),
    findCheckOwned: vi.fn(),
    deleteCheck: vi.fn(),
    findChecks: vi.fn(),
  },
}));

const MEMBER_ID = '9a8b7c6d-1d2a-4c3b-9e8f-0a1b2c3d4e5f';
const ROUTINE_ID = '7e6d5c4b-1d2a-4c3b-9e8f-0a1b2c3d4e5f';
const DAY_ID = '2b3c4d5e-1d2a-4c3b-9e8f-0a1b2c3d4e5f';
const ROUTINE_EXERCISE_ID = '8c9d0e1f-1d2a-4c3b-9e8f-0a1b2c3d4e5f';
const CHECK_ID = 'a1b2c3d4-1d2a-4c3b-9e8f-0a1b2c3d4e5f';

const exerciseCache = {
  externalId: 'ex-001',
  name: 'Sentadilla',
  gifUrl: 'https://cdn.example.com/sentadilla.gif',
  targetMuscles: ['cuádriceps'],
  bodyParts: ['piernas'],
  equipments: ['barra'],
  secondaryMuscles: ['glúteos'],
  instructions: ['Bajá controlado', 'Subí empujando el piso'],
  fetchedAt: new Date('2026-11-01T10:00:00.000Z'),
};

function routineEntity() {
  return {
    id: ROUTINE_ID,
    name: 'Fuerza',
    description: 'Rutina de fuerza',
    trainerId: 'trainer-id',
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
            id: ROUTINE_EXERCISE_ID,
            routineDayId: DAY_ID,
            exerciseExternalId: 'ex-001',
            order: 1,
            sets: 4,
            reps: '8-10',
            restSec: 90,
            weightKg: { toNumber: () => 60 },
            notes: null,
            exercise: exerciseCache,
          },
        ],
      },
    ],
  };
}

function checkEntity(overrides: Record<string, unknown> = {}) {
  return {
    id: CHECK_ID,
    memberId: MEMBER_ID,
    routineDayId: DAY_ID,
    routineExerciseId: ROUTINE_EXERCISE_ID,
    clientId: 'offline-123',
    completedAt: new Date('2026-12-01T15:30:00.000Z'),
    routineDay: {
      id: DAY_ID,
      title: 'Piernas',
      routine: { id: ROUTINE_ID, name: 'Fuerza' },
    },
    routineExercise: {
      id: ROUTINE_EXERCISE_ID,
      exercise: exerciseCache,
    },
    ...overrides,
  };
}

const checkResponse = {
  id: CHECK_ID,
  clientId: 'offline-123',
  completedAt: '2026-12-01T15:30:00.000Z',
  routine: { id: ROUTINE_ID, name: 'Fuerza' },
  day: { id: DAY_ID, title: 'Piernas' },
  exercise: { id: ROUTINE_EXERCISE_ID, name: 'Sentadilla' },
};

function bearer(role: Role = 'MEMBER'): string {
  return `Bearer ${signAccessToken({ id: MEMBER_ID, role })}`;
}

const app = createApp();

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(memberRepository.findOnboardingStatus).mockResolvedValue({
    onboardingCompleted: true,
  });
});

describe('GET /api/me/routines', () => {
  it('sin token responde 401', async () => {
    const res = await request(app).get('/api/me/routines');

    expect(res.status).toBe(401);
    expect(routineRepository.findActiveByMember).not.toHaveBeenCalled();
  });

  it.each(['ADMIN', 'TRAINER'] as const)('con rol %s responde 403', async (role) => {
    const res = await request(app).get('/api/me/routines').set('Authorization', bearer(role));

    expect(res.status).toBe(403);
    expect(routineRepository.findActiveByMember).not.toHaveBeenCalled();
  });

  it('devuelve las rutinas del alumno con los datos del ejercicio', async () => {
    vi.mocked(routineRepository.findActiveByMember).mockResolvedValue([routineEntity()] as never);

    const res = await request(app).get('/api/me/routines').set('Authorization', bearer());

    expect(res.status).toBe(200);
    expect(res.body).toEqual([
      {
        id: ROUTINE_ID,
        name: 'Fuerza',
        description: 'Rutina de fuerza',
        startDate: '2026-12-01',
        endDate: null,
        days: [
          {
            id: DAY_ID,
            order: 1,
            dayOfWeek: 1,
            title: 'Piernas',
            exercises: [
              {
                id: ROUTINE_EXERCISE_ID,
                order: 1,
                sets: 4,
                reps: '8-10',
                restSec: 90,
                weightKg: 60,
                notes: null,
                exercise: {
                  externalId: 'ex-001',
                  name: 'Sentadilla',
                  gifUrl: 'https://cdn.example.com/sentadilla.gif',
                  targetMuscles: ['cuádriceps'],
                  bodyParts: ['piernas'],
                  equipments: ['barra'],
                  secondaryMuscles: ['glúteos'],
                  instructions: ['Bajá controlado', 'Subí empujando el piso'],
                  originalName: null,
                },
              },
            ],
          },
        ],
      },
    ]);
    expect(routineRepository.findActiveByMember).toHaveBeenCalledWith(MEMBER_ID);
  });
});

describe('GET /api/me/routines/:id', () => {
  it('con un id inválido responde 400', async () => {
    const res = await request(app)
      .get('/api/me/routines/no-es-uuid')
      .set('Authorization', bearer());

    expect(res.status).toBe(400);
    expect(routineRepository.findOwned).not.toHaveBeenCalled();
  });

  it('si la rutina no existe o es de otro alumno responde 404', async () => {
    vi.mocked(routineRepository.findOwned).mockResolvedValue(null);

    const res = await request(app)
      .get(`/api/me/routines/${ROUTINE_ID}`)
      .set('Authorization', bearer());

    expect(res.status).toBe(404);
    expect(routineRepository.findOwned).toHaveBeenCalledWith(ROUTINE_ID, MEMBER_ID);
  });

  it('devuelve el detalle de la rutina', async () => {
    vi.mocked(routineRepository.findOwned).mockResolvedValue(routineEntity() as never);

    const res = await request(app)
      .get(`/api/me/routines/${ROUTINE_ID}`)
      .set('Authorization', bearer());

    expect(res.status).toBe(200);
    expect(res.body.id).toBe(ROUTINE_ID);
    expect(res.body.days[0].exercises[0].exercise.gifUrl).toBe(
      'https://cdn.example.com/sentadilla.gif',
    );
  });
});

describe('POST /api/me/routines/checks', () => {
  const body = {
    routineDayId: DAY_ID,
    routineExerciseId: ROUTINE_EXERCISE_ID,
    clientId: 'offline-123',
  };

  it('sin routineDayId responde 400', async () => {
    const res = await request(app)
      .post('/api/me/routines/checks')
      .set('Authorization', bearer())
      .send({});

    expect(res.status).toBe(400);
    expect(routineRepository.createCheck).not.toHaveBeenCalled();
  });

  it('crea el check y responde 201', async () => {
    vi.mocked(routineRepository.findCheckByClientId).mockResolvedValue(null);
    vi.mocked(routineRepository.findDayOwned).mockResolvedValue({ id: DAY_ID } as never);
    vi.mocked(routineRepository.findExerciseInDay).mockResolvedValue({
      id: ROUTINE_EXERCISE_ID,
    } as never);
    vi.mocked(routineRepository.createCheck).mockResolvedValue(checkEntity() as never);

    const res = await request(app)
      .post('/api/me/routines/checks')
      .set('Authorization', bearer())
      .send(body);

    expect(res.status).toBe(201);
    expect(res.body).toEqual(checkResponse);
    expect(routineRepository.createCheck).toHaveBeenCalledWith({
      memberId: MEMBER_ID,
      routineDayId: DAY_ID,
      routineExerciseId: ROUTINE_EXERCISE_ID,
      clientId: 'offline-123',
    });
  });

  it('un check repetido con el mismo clientId no se duplica', async () => {
    vi.mocked(routineRepository.findCheckByClientId).mockResolvedValue(checkEntity() as never);

    const res = await request(app)
      .post('/api/me/routines/checks')
      .set('Authorization', bearer())
      .send(body);

    expect(res.status).toBe(200);
    expect(res.body).toEqual(checkResponse);
    expect(routineRepository.findCheckByClientId).toHaveBeenCalledWith(MEMBER_ID, 'offline-123');
    expect(routineRepository.createCheck).not.toHaveBeenCalled();
  });

  it('marca el día completo cuando no viene routineExerciseId', async () => {
    vi.mocked(routineRepository.findDayOwned).mockResolvedValue({ id: DAY_ID } as never);
    vi.mocked(routineRepository.createCheck).mockResolvedValue(
      checkEntity({ routineExerciseId: null, routineExercise: null, clientId: null }) as never,
    );

    const res = await request(app)
      .post('/api/me/routines/checks')
      .set('Authorization', bearer())
      .send({ routineDayId: DAY_ID });

    expect(res.status).toBe(201);
    expect(res.body.exercise).toBeNull();
    expect(routineRepository.findExerciseInDay).not.toHaveBeenCalled();
    expect(routineRepository.createCheck).toHaveBeenCalledWith({
      memberId: MEMBER_ID,
      routineDayId: DAY_ID,
      routineExerciseId: null,
      clientId: null,
    });
  });

  it('si el día no es del alumno responde 404', async () => {
    vi.mocked(routineRepository.findCheckByClientId).mockResolvedValue(null);
    vi.mocked(routineRepository.findDayOwned).mockResolvedValue(null);

    const res = await request(app)
      .post('/api/me/routines/checks')
      .set('Authorization', bearer())
      .send(body);

    expect(res.status).toBe(404);
    expect(routineRepository.createCheck).not.toHaveBeenCalled();
  });

  it('si el ejercicio no pertenece a ese día responde 404', async () => {
    vi.mocked(routineRepository.findCheckByClientId).mockResolvedValue(null);
    vi.mocked(routineRepository.findDayOwned).mockResolvedValue({ id: DAY_ID } as never);
    vi.mocked(routineRepository.findExerciseInDay).mockResolvedValue(null);

    const res = await request(app)
      .post('/api/me/routines/checks')
      .set('Authorization', bearer())
      .send(body);

    expect(res.status).toBe(404);
    expect(routineRepository.createCheck).not.toHaveBeenCalled();
  });
});

describe('DELETE /api/me/routines/checks/:id', () => {
  it('si el check no existe o es de otro alumno responde 404', async () => {
    vi.mocked(routineRepository.findCheckOwned).mockResolvedValue(null);

    const res = await request(app)
      .delete(`/api/me/routines/checks/${CHECK_ID}`)
      .set('Authorization', bearer());

    expect(res.status).toBe(404);
    expect(routineRepository.findCheckOwned).toHaveBeenCalledWith(CHECK_ID, MEMBER_ID);
    expect(routineRepository.deleteCheck).not.toHaveBeenCalled();
  });

  it('borra el check y responde 204', async () => {
    vi.mocked(routineRepository.findCheckOwned).mockResolvedValue({ id: CHECK_ID } as never);
    vi.mocked(routineRepository.deleteCheck).mockResolvedValue(undefined);

    const res = await request(app)
      .delete(`/api/me/routines/checks/${CHECK_ID}`)
      .set('Authorization', bearer());

    expect(res.status).toBe(204);
    expect(routineRepository.deleteCheck).toHaveBeenCalledWith(CHECK_ID);
  });
});

describe('GET /api/me/history', () => {
  it('con una fecha inválida responde 400', async () => {
    const res = await request(app).get('/api/me/history?from=ayer').set('Authorization', bearer());

    expect(res.status).toBe(400);
    expect(routineRepository.findChecks).not.toHaveBeenCalled();
  });

  it('agrupa los checks por fecha y por rutina', async () => {
    vi.mocked(routineRepository.findChecks).mockResolvedValue([
      checkEntity(),
      checkEntity({ id: 'segundo-check', clientId: null }),
    ] as never);

    const res = await request(app).get('/api/me/history').set('Authorization', bearer());

    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0].date).toBe('2026-12-01');
    expect(res.body[0].routines).toHaveLength(1);
    expect(res.body[0].routines[0].routineName).toBe('Fuerza');
    expect(res.body[0].routines[0].checks).toHaveLength(2);
  });

  it('pasa el rango de fechas al repository', async () => {
    vi.mocked(routineRepository.findChecks).mockResolvedValue([]);

    const res = await request(app)
      .get('/api/me/history?from=2026-12-01&to=2026-12-31')
      .set('Authorization', bearer());

    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
    expect(routineRepository.findChecks).toHaveBeenCalledWith({
      memberId: MEMBER_ID,
      from: new Date('2026-12-01T00:00:00.000Z'),
      to: new Date('2026-12-31T00:00:00.000Z'),
    });
  });
});
