import type { Role } from '@prisma/client';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../../../src/app.js';
import { signAccessToken } from '../../../../src/lib/jwt.js';
import { exerciseService } from '../../../../src/modules/exercises/exercises.service.js';
import { routineRepository } from '../../../../src/modules/routines/routines.repository.js';

vi.mock('../../../../src/modules/routines/routines.repository.js', () => ({
  routineRepository: {
    findMemberForAssignment: vi.fn(),
    findByTrainer: vi.fn(),
    findOwnedByTrainer: vi.fn(),
    createForTrainer: vi.fn(),
    updateForTrainer: vi.fn(),
    deleteById: vi.fn(),
  },
}));

vi.mock('../../../../src/modules/exercises/exercises.service.js', () => ({
  exerciseService: {
    getById: vi.fn(),
  },
}));

const TRAINER_ID = '11111111-1111-4111-8111-111111111111';
const OTHER_TRAINER_ID = '22222222-2222-4222-8222-222222222222';
const MEMBER_ID = '33333333-3333-4333-8333-333333333333';
const ROUTINE_ID = '44444444-4444-4444-8444-444444444444';
const DAY_ID = '55555555-5555-4555-8555-555555555555';
const ROUTINE_EX_ID = '66666666-6666-4666-8666-666666666666';

const exerciseCache = {
  externalId: 'ex-001',
  name: 'Sentadilla',
  gifUrl: 'https://cdn.example.com/sentadilla.gif',
  targetMuscles: ['quads'],
  bodyParts: ['upper legs'],
  equipments: ['barbell'],
  secondaryMuscles: ['glutes'],
  instructions: ['Bajar controlado', 'Subir empujando'],
  fetchedAt: new Date('2026-12-01T10:00:00.000Z'),
};

function routineEntity(overrides: Record<string, unknown> = {}) {
  return {
    id: ROUTINE_ID,
    name: 'Fuerza inicial',
    description: 'Plan de 4 semanas',
    trainerId: TRAINER_ID,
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
            id: ROUTINE_EX_ID,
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
    ...overrides,
  };
}

function bearer(role: Role = 'TRAINER', id = TRAINER_ID): string {
  return `Bearer ${signAccessToken({ id, role })}`;
}

const app = createApp();

beforeEach(() => {
  vi.clearAllMocks();
});

describe('Auth y RBAC en /api/trainer/routines', () => {
  it('sin token responde 401', async () => {
    const res = await request(app).get('/api/trainer/routines');
    expect(res.status).toBe(401);
  });

  it.each(['MEMBER', 'ADMIN'] as const)('con rol %s responde 403', async (role) => {
    const res = await request(app)
      .get('/api/trainer/routines')
      .set('Authorization', bearer(role));
    expect(res.status).toBe(403);
  });
});

describe('GET /api/trainer/routines', () => {
  it('lista las rutinas del entrenador con filtros opcionales', async () => {
    vi.mocked(routineRepository.findByTrainer).mockResolvedValue([routineEntity()] as never);

    const res = await request(app)
      .get(`/api/trainer/routines?memberId=${MEMBER_ID}&active=true`)
      .set('Authorization', bearer());

    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0]).toMatchObject({
      id: ROUTINE_ID,
      memberId: MEMBER_ID,
      name: 'Fuerza inicial',
      active: true,
    });
    expect(routineRepository.findByTrainer).toHaveBeenCalledWith({
      trainerId: TRAINER_ID,
      memberId: MEMBER_ID,
      active: true,
    });
  });

  it('con memberId inválido responde 400', async () => {
    const res = await request(app)
      .get('/api/trainer/routines?memberId=no-uuid')
      .set('Authorization', bearer());

    expect(res.status).toBe(400);
    expect(routineRepository.findByTrainer).not.toHaveBeenCalled();
  });
});

describe('GET /api/trainer/routines/:id', () => {
  it('devuelve el detalle de la rutina del entrenador', async () => {
    vi.mocked(routineRepository.findOwnedByTrainer).mockResolvedValue(routineEntity() as never);

    const res = await request(app)
      .get(`/api/trainer/routines/${ROUTINE_ID}`)
      .set('Authorization', bearer());

    expect(res.status).toBe(200);
    expect(res.body.id).toBe(ROUTINE_ID);
    expect(res.body.days[0].exercises[0].exercise.name).toBe('Sentadilla');
  });

  it('si no existe o es de otro entrenador responde 404', async () => {
    vi.mocked(routineRepository.findOwnedByTrainer).mockResolvedValue(null);

    const res = await request(app)
      .get(`/api/trainer/routines/${ROUTINE_ID}`)
      .set('Authorization', bearer());

    expect(res.status).toBe(404);
  });
});

describe('POST /api/trainer/routines', () => {
  const validBody = {
    memberId: MEMBER_ID,
    name: 'Fuerza inicial',
    description: 'Plan de 4 semanas',
    startDate: '2026-12-01',
    days: [
      {
        title: 'Piernas',
        dayOfWeek: 1,
        exercises: [
          {
            exerciseExternalId: 'ex-001',
            sets: 4,
            reps: '8-10',
            restSec: 90,
            weightKg: 60,
          },
        ],
      },
    ],
  };

  it('crea la rutina para un alumno propio y responde 201', async () => {
    vi.mocked(routineRepository.findMemberForAssignment).mockResolvedValue({
      userId: MEMBER_ID,
      trainerId: TRAINER_ID,
    });
    vi.mocked(exerciseService.getById).mockResolvedValue({} as never);
    vi.mocked(routineRepository.createForTrainer).mockResolvedValue(routineEntity() as never);

    const res = await request(app)
      .post('/api/trainer/routines')
      .set('Authorization', bearer())
      .send(validBody);

    expect(res.status).toBe(201);
    expect(res.body.id).toBe(ROUTINE_ID);
    expect(res.body.memberId).toBe(MEMBER_ID);
    expect(exerciseService.getById).toHaveBeenCalledWith('ex-001');
  });

  it('si el alumno pertenece a otro entrenador responde 403', async () => {
    vi.mocked(routineRepository.findMemberForAssignment).mockResolvedValue({
      userId: MEMBER_ID,
      trainerId: OTHER_TRAINER_ID,
    });

    const res = await request(app)
      .post('/api/trainer/routines')
      .set('Authorization', bearer())
      .send(validBody);

    expect(res.status).toBe(403);
    expect(routineRepository.createForTrainer).not.toHaveBeenCalled();
  });

  it('con datos inválidos responde 400', async () => {
    const res = await request(app)
      .post('/api/trainer/routines')
      .set('Authorization', bearer())
      .send({ memberId: 'malo', name: '', days: [] });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });
});

describe('PUT /api/trainer/routines/:id', () => {
  it('actualiza la rutina del entrenador y responde 200', async () => {
    vi.mocked(routineRepository.findOwnedByTrainer).mockResolvedValue(routineEntity() as never);
    vi.mocked(routineRepository.updateForTrainer).mockResolvedValue(
      routineEntity({ name: 'Fuerza avanzada', active: false }) as never,
    );

    const res = await request(app)
      .put(`/api/trainer/routines/${ROUTINE_ID}`)
      .set('Authorization', bearer())
      .send({ name: 'Fuerza avanzada', active: false });

    expect(res.status).toBe(200);
    expect(res.body.name).toBe('Fuerza avanzada');
    expect(res.body.active).toBe(false);
  });

  it('con body vacío responde 400', async () => {
    const res = await request(app)
      .put(`/api/trainer/routines/${ROUTINE_ID}`)
      .set('Authorization', bearer())
      .send({});

    expect(res.status).toBe(400);
    expect(routineRepository.updateForTrainer).not.toHaveBeenCalled();
  });

  it('si la rutina es de otro entrenador responde 404', async () => {
    vi.mocked(routineRepository.findOwnedByTrainer).mockResolvedValue(null);

    const res = await request(app)
      .put(`/api/trainer/routines/${ROUTINE_ID}`)
      .set('Authorization', bearer())
      .send({ name: 'Intento ajeno' });

    expect(res.status).toBe(404);
  });
});

describe('DELETE /api/trainer/routines/:id', () => {
  it('elimina la rutina del entrenador y responde 204', async () => {
    vi.mocked(routineRepository.findOwnedByTrainer).mockResolvedValue(routineEntity() as never);
    vi.mocked(routineRepository.deleteById).mockResolvedValue(undefined);

    const res = await request(app)
      .delete(`/api/trainer/routines/${ROUTINE_ID}`)
      .set('Authorization', bearer());

    expect(res.status).toBe(204);
    expect(routineRepository.deleteById).toHaveBeenCalledWith(ROUTINE_ID);
  });

  it('si la rutina no existe o es de otro entrenador responde 404', async () => {
    vi.mocked(routineRepository.findOwnedByTrainer).mockResolvedValue(null);

    const res = await request(app)
      .delete(`/api/trainer/routines/${ROUTINE_ID}`)
      .set('Authorization', bearer());

    expect(res.status).toBe(404);
    expect(routineRepository.deleteById).not.toHaveBeenCalled();
  });
});
