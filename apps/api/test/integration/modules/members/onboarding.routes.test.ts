import crypto from 'node:crypto';
import type { Role, Schedule } from '@prisma/client';
import express from 'express';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../../../src/app.js';
import { signAccessToken } from '../../../../src/lib/jwt.js';
import { errorHandler } from '../../../../src/middlewares/error-handler.js';
import { requireAuth } from '../../../../src/middlewares/require-auth.js';
import { requireOnboarding } from '../../../../src/middlewares/require-onboarding.js';
import { requireRole } from '../../../../src/middlewares/require-role.js';
import type { ScheduleData } from '../../../../src/modules/schedules/schedules.repository.js';
import type { TrainerWithProfile } from '../../../../src/modules/trainers/trainers.dto.js';

interface MemberState {
  onboardingCompleted: boolean;
  trainerId: string | null;
  schedules: Schedule[];
}

const membersStore = new Map<string, MemberState>();
const trainersStore = new Map<string, TrainerWithProfile>();

vi.mock('../../../../src/modules/members/members.repository.js', () => ({
  memberRepository: {
    findOnboardingStatus: vi.fn(async (memberId: string) => {
      const m = membersStore.get(memberId);
      return m ? { onboardingCompleted: m.onboardingCompleted } : null;
    }),
    findOnboardingProfile: vi.fn(async (memberId: string) => {
      const m = membersStore.get(memberId);
      if (!m) return null;
      return {
        userId: memberId,
        onboardingCompleted: m.onboardingCompleted,
        trainerId: m.trainerId,
        trainer: m.trainerId ? (trainersStore.get(m.trainerId) ?? null) : null,
        schedules: m.schedules,
      };
    }),
    findTrainerAssignment: vi.fn(async (memberId: string) => {
      const m = membersStore.get(memberId);
      return m ? { trainerId: m.trainerId } : null;
    }),
    completeOnboarding: vi.fn(
      async (memberId: string, trainerId: string, schedules: ScheduleData[]) => {
        const m = membersStore.get(memberId)!;
        const created: Schedule[] = schedules
          .map((s) => ({
            id: crypto.randomUUID(),
            memberId,
            dayOfWeek: s.dayOfWeek,
            startTime: s.startTime,
            endTime: s.endTime,
            createdAt: new Date(),
            updatedAt: new Date(),
          }))
          .sort((a, b) => a.dayOfWeek - b.dayOfWeek || a.startTime.localeCompare(b.startTime));
        m.trainerId = trainerId;
        m.onboardingCompleted = true;
        m.schedules = created;
        return created;
      },
    ),
    changeTrainer: vi.fn(async (memberId: string, trainerId: string) => {
      const m = membersStore.get(memberId)!;
      m.trainerId = trainerId;
      return { deactivatedRoutines: 0 };
    }),
  },
}));

vi.mock('../../../../src/modules/trainers/trainers.repository.js', () => ({
  trainerRepository: {
    findActiveById: vi.fn(async (id: string) => {
      const t = trainersStore.get(id);
      if (!t || t.role !== 'TRAINER' || t.status !== 'ACTIVE' || t.deletedAt !== null) {
        return null;
      }
      return t;
    }),
  },
}));

vi.mock('../../../../src/modules/schedules/schedules.repository.js', () => ({
  scheduleRepository: {
    findByMember: vi.fn(async (memberId: string) => membersStore.get(memberId)?.schedules ?? []),
  },
}));

const NEW_MEMBER_ID = '9a8b7c6d-1d2a-4c3b-9e8f-0a1b2c3d4e5f';
const LAURA_ID = '11111111-1111-4111-8111-111111111111';
const INACTIVE_TRAINER_ID = '22222222-2222-4222-8222-222222222222';
const ADMIN_AS_TRAINER_ID = '33333333-3333-4333-8333-333333333333';

function bearer(userId: string, role: Role = 'MEMBER'): string {
  return `Bearer ${signAccessToken({ id: userId, role })}`;
}

const app = createApp();

beforeEach(() => {
  vi.clearAllMocks();
  membersStore.clear();
  trainersStore.clear();

  // Alumno nuevo equivalente a `nuevo.alumno@gymtonic.local` del seed (onboardingCompleted = false)
  membersStore.set(NEW_MEMBER_ID, {
    onboardingCompleted: false,
    trainerId: null,
    schedules: [],
  });

  trainersStore.set(LAURA_ID, {
    id: LAURA_ID,
    email: 'laura.gomez@gymtonic.local',
    passwordHash: 'hash',
    firstName: 'Laura',
    lastName: 'Gómez',
    phone: null,
    role: 'TRAINER',
    status: 'ACTIVE',
    createdAt: new Date(),
    updatedAt: new Date(),
    deletedAt: null,
    trainerProfile: {
      userId: LAURA_ID,
      hourlyRate: 8000 as never,
      perStudentRate: 3000 as never,
      specialty: 'Hipertrofia y fuerza',
      bio: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      availability: [
        {
          id: 'avail-1',
          trainerId: LAURA_ID,
          dayOfWeek: 1,
          startTime: '07:00',
          endTime: '13:00',
        },
      ],
    },
  });

  trainersStore.set(INACTIVE_TRAINER_ID, {
    ...trainersStore.get(LAURA_ID)!,
    id: INACTIVE_TRAINER_ID,
    status: 'INACTIVE',
  });

  trainersStore.set(ADMIN_AS_TRAINER_ID, {
    ...trainersStore.get(LAURA_ID)!,
    id: ADMIN_AS_TRAINER_ID,
    role: 'ADMIN',
  });
});

describe('GET /api/me/onboarding', () => {
  it('sin token responde 401', async () => {
    const res = await request(app).get('/api/me/onboarding');
    expect(res.status).toBe(401);
  });

  it.each(['ADMIN', 'TRAINER'] as const)('con rol %s responde 403', async (role) => {
    const res = await request(app)
      .get('/api/me/onboarding')
      .set('Authorization', bearer(NEW_MEMBER_ID, role));
    expect(res.status).toBe(403);
  });

  it('devuelve onboardingCompleted = false para el alumno nuevo', async () => {
    const res = await request(app)
      .get('/api/me/onboarding')
      .set('Authorization', bearer(NEW_MEMBER_ID));

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      onboardingCompleted: false,
      trainer: null,
      schedules: [],
    });
  });
});

describe('POST /api/me/onboarding y bloqueo requireOnboarding', () => {
  const validPayload = {
    trainerId: LAURA_ID,
    schedules: [
      { dayOfWeek: 1, startTime: '08:00', endTime: '09:30' },
      { dayOfWeek: 3, startTime: '08:00', endTime: '09:30' },
    ],
  };

  it('sin token responde 401', async () => {
    const res = await request(app).post('/api/me/onboarding').send(validPayload);
    expect(res.status).toBe(401);
  });

  it.each(['ADMIN', 'TRAINER'] as const)('con rol %s responde 403', async (role) => {
    const res = await request(app)
      .post('/api/me/onboarding')
      .set('Authorization', bearer(NEW_MEMBER_ID, role))
      .send(validPayload);
    expect(res.status).toBe(403);
  });

  it('rechaza body inválido con 400 VALIDATION_ERROR', async () => {
    const res = await request(app)
      .post('/api/me/onboarding')
      .set('Authorization', bearer(NEW_MEMBER_ID))
      .send({ trainerId: 'no-uuid', schedules: [] });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('rechaza un entrenador inactivo o que no tiene rol TRAINER con 404', async () => {
    const inactiveRes = await request(app)
      .post('/api/me/onboarding')
      .set('Authorization', bearer(NEW_MEMBER_ID))
      .send({ ...validPayload, trainerId: INACTIVE_TRAINER_ID });
    expect(inactiveRes.status).toBe(404);

    const adminRes = await request(app)
      .post('/api/me/onboarding')
      .set('Authorization', bearer(NEW_MEMBER_ID))
      .send({ ...validPayload, trainerId: ADMIN_AS_TRAINER_ID });
    expect(adminRes.status).toBe(404);
  });

  it('bloquea rutas de alumno con 403 ONBOARDING_REQUIRED hasta completar el onboarding', async () => {
    const token = bearer(NEW_MEMBER_ID);

    // 1. Antes del onboarding, las rutas protegidas de alumno responden 403 ONBOARDING_REQUIRED
    const blockedSchedules = await request(app)
      .get('/api/me/schedules')
      .set('Authorization', token);
    expect(blockedSchedules.status).toBe(403);
    expect(blockedSchedules.body.error.code).toBe('ONBOARDING_REQUIRED');

    const blockedTrainer = await request(app)
      .put('/api/me/trainer')
      .set('Authorization', token)
      .send({ trainerId: LAURA_ID });
    expect(blockedTrainer.status).toBe(403);
    expect(blockedTrainer.body.error.code).toBe('ONBOARDING_REQUIRED');

    // Simulación de ruta /api/me/routines protegida con requireOnboarding
    const routinesTestApp = express();
    routinesTestApp.get(
      '/api/me/routines',
      requireAuth,
      requireRole('MEMBER'),
      requireOnboarding,
      (_req, res) => {
        res.json({ items: [] });
      },
    );
    routinesTestApp.use(errorHandler);

    const blockedRoutines = await request(routinesTestApp)
      .get('/api/me/routines')
      .set('Authorization', token);
    expect(blockedRoutines.status).toBe(403);
    expect(blockedRoutines.body.error.code).toBe('ONBOARDING_REQUIRED');

    // 2. El alumno completa el onboarding
    const completeRes = await request(app)
      .post('/api/me/onboarding')
      .set('Authorization', token)
      .send(validPayload);

    expect(completeRes.status).toBe(200);
    expect(completeRes.body.onboardingCompleted).toBe(true);
    expect(completeRes.body.trainer.id).toBe(LAURA_ID);
    expect(completeRes.body.schedules).toHaveLength(2);

    // 3. Ya puede acceder a /api/me/schedules, /api/me/routines y /api/me/onboarding refleja el estado
    const allowedSchedules = await request(app)
      .get('/api/me/schedules')
      .set('Authorization', token);
    expect(allowedSchedules.status).toBe(200);
    expect(allowedSchedules.body).toHaveLength(2);

    const allowedRoutines = await request(routinesTestApp)
      .get('/api/me/routines')
      .set('Authorization', token);
    expect(allowedRoutines.status).toBe(200);

    const statusRes = await request(app).get('/api/me/onboarding').set('Authorization', token);
    expect(statusRes.status).toBe(200);
    expect(statusRes.body.onboardingCompleted).toBe(true);

    // 4. Intentar completar el onboarding por segunda vez devuelve 409 CONFLICT
    const duplicateRes = await request(app)
      .post('/api/me/onboarding')
      .set('Authorization', token)
      .send(validPayload);
    expect(duplicateRes.status).toBe(409);
    expect(duplicateRes.body.error.code).toBe('CONFLICT');
  });
});
