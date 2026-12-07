import { beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import type { Role } from '@prisma/client';
import { createApp } from '../../../../src/app.js';
import { signAccessToken } from '../../../../src/lib/jwt.js';
import { getExercisePng } from '../../../../src/modules/routines/exercise-image.js';
import { memberRepository } from '../../../../src/modules/members/members.repository.js';
import { routineRepository } from '../../../../src/modules/routines/routines.repository.js';

// Reemplazamos los repositories y la descarga de imágenes: estos tests prueban HTTP, no la base ni la red.
vi.mock('../../../../src/modules/members/members.repository.js', () => ({
  memberRepository: {
    findOnboardingStatus: vi.fn(),
  },
}));

vi.mock('../../../../src/modules/routines/routines.repository.js', () => ({
  routineRepository: {
    findOwnedForPdf: vi.fn(),
    findOfTrainerForPdf: vi.fn(),
  },
}));

vi.mock('../../../../src/modules/routines/exercise-image.js', () => ({
  getExercisePng: vi.fn(),
}));

const MEMBER_ID = '9a8b7c6d-1d2a-4c3b-9e8f-0a1b2c3d4e5f';
const TRAINER_ID = '4d5e6f70-1d2a-4c3b-9e8f-0a1b2c3d4e5f';
const ROUTINE_ID = '7e6d5c4b-1d2a-4c3b-9e8f-0a1b2c3d4e5f';
const DAY_ID = '2b3c4d5e-1d2a-4c3b-9e8f-0a1b2c3d4e5f';
const ROUTINE_EXERCISE_ID = '8c9d0e1f-1d2a-4c3b-9e8f-0a1b2c3d4e5f';

// PNG válido de 1x1 píxel, para probar que el PDF embebe imágenes.
const PNG_1X1 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);

function routineEntity() {
  return {
    id: ROUTINE_ID,
    name: 'Fuerza',
    description: 'Rutina de fuerza',
    trainerId: TRAINER_ID,
    memberId: MEMBER_ID,
    startDate: new Date('2026-12-01T00:00:00.000Z'),
    endDate: null,
    active: true,
    createdAt: new Date('2026-12-01T10:00:00.000Z'),
    updatedAt: new Date('2026-12-01T10:00:00.000Z'),
    member: { user: { firstName: 'Ana', lastName: 'Pérez' } },
    trainer: { user: { firstName: 'Luis', lastName: 'Gómez' } },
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
            notes: 'Controlar la bajada',
            exercise: {
              externalId: 'ex-001',
              name: 'Sentadilla',
              gifUrl: 'https://cdn.example.com/sentadilla.gif',
              targetMuscles: ['cuádriceps'],
              bodyParts: ['piernas'],
              equipments: ['barra'],
              secondaryMuscles: ['glúteos'],
              instructions: ['Bajá controlado'],
              fetchedAt: new Date('2026-11-01T10:00:00.000Z'),
            },
          },
        ],
      },
    ],
  };
}

function bearer(role: Role, id: string): string {
  return `Bearer ${signAccessToken({ id, role })}`;
}

/** supertest solo guarda como texto o JSON; para el PDF hay que juntar los bytes a mano. */
function binaryParser(res: any, callback: (error: Error | null, body: Buffer) => void): void {
  const chunks: Buffer[] = [];
  res.on('data', (chunk: Buffer) => chunks.push(chunk));
  res.on('end', () => callback(null, Buffer.concat(chunks)));
}

const app = createApp();

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(memberRepository.findOnboardingStatus).mockResolvedValue({
    onboardingCompleted: true,
  });
  vi.mocked(getExercisePng).mockResolvedValue(PNG_1X1);
});

describe('GET /api/me/routines/:id/pdf', () => {
  it('sin token responde 401', async () => {
    const res = await request(app).get(`/api/me/routines/${ROUTINE_ID}/pdf`);

    expect(res.status).toBe(401);
    expect(routineRepository.findOwnedForPdf).not.toHaveBeenCalled();
  });

  it('con rol TRAINER responde 403', async () => {
    const res = await request(app)
      .get(`/api/me/routines/${ROUTINE_ID}/pdf`)
      .set('Authorization', bearer('TRAINER', TRAINER_ID));

    expect(res.status).toBe(403);
    expect(routineRepository.findOwnedForPdf).not.toHaveBeenCalled();
  });

  it('con un id inválido responde 400', async () => {
    const res = await request(app)
      .get('/api/me/routines/no-es-uuid/pdf')
      .set('Authorization', bearer('MEMBER', MEMBER_ID));

    expect(res.status).toBe(400);
    expect(routineRepository.findOwnedForPdf).not.toHaveBeenCalled();
  });

  it('si la rutina no existe o es de otro alumno responde 404', async () => {
    vi.mocked(routineRepository.findOwnedForPdf).mockResolvedValue(null);

    const res = await request(app)
      .get(`/api/me/routines/${ROUTINE_ID}/pdf`)
      .set('Authorization', bearer('MEMBER', MEMBER_ID));

    expect(res.status).toBe(404);
    expect(routineRepository.findOwnedForPdf).toHaveBeenCalledWith(ROUTINE_ID, MEMBER_ID);
  });

  it('devuelve un PDF válido con nombre de archivo legible', async () => {
    vi.mocked(routineRepository.findOwnedForPdf).mockResolvedValue(routineEntity() as never);

    const res = await request(app)
      .get(`/api/me/routines/${ROUTINE_ID}/pdf`)
      .set('Authorization', bearer('MEMBER', MEMBER_ID))
      .buffer(true)
      .parse(binaryParser);

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('application/pdf');
    expect(res.headers['content-disposition']).toBe(
      'attachment; filename="rutina-fuerza-perez.pdf"',
    );
    expect(res.headers['cache-control']).toBe('private, no-store');

    const pdf = res.body as Buffer;
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
    expect(pdf.length).toBeGreaterThan(1000);
    expect(getExercisePng).toHaveBeenCalledWith('https://cdn.example.com/sentadilla.gif');
  });

  it('si la imagen no se puede descargar igual genera el PDF', async () => {
    vi.mocked(routineRepository.findOwnedForPdf).mockResolvedValue(routineEntity() as never);
    vi.mocked(getExercisePng).mockResolvedValue(null);

    const res = await request(app)
      .get(`/api/me/routines/${ROUTINE_ID}/pdf`)
      .set('Authorization', bearer('MEMBER', MEMBER_ID))
      .buffer(true)
      .parse(binaryParser);

    expect(res.status).toBe(200);
    expect((res.body as Buffer).subarray(0, 5).toString()).toBe('%PDF-');
  });
});

describe('GET /api/trainer/routines/:id/pdf', () => {
  it('sin token responde 401', async () => {
    const res = await request(app).get(`/api/trainer/routines/${ROUTINE_ID}/pdf`);

    expect(res.status).toBe(401);
    expect(routineRepository.findOfTrainerForPdf).not.toHaveBeenCalled();
  });

  it('con rol MEMBER responde 403', async () => {
    const res = await request(app)
      .get(`/api/trainer/routines/${ROUTINE_ID}/pdf`)
      .set('Authorization', bearer('MEMBER', MEMBER_ID));

    expect(res.status).toBe(403);
    expect(routineRepository.findOfTrainerForPdf).not.toHaveBeenCalled();
  });

  it('si la rutina no existe o es de otro entrenador responde 404', async () => {
    vi.mocked(routineRepository.findOfTrainerForPdf).mockResolvedValue(null);

    const res = await request(app)
      .get(`/api/trainer/routines/${ROUTINE_ID}/pdf`)
      .set('Authorization', bearer('TRAINER', TRAINER_ID));

    expect(res.status).toBe(404);
    expect(routineRepository.findOfTrainerForPdf).toHaveBeenCalledWith(ROUTINE_ID, TRAINER_ID);
  });

  it('devuelve el PDF de una rutina del entrenador', async () => {
    vi.mocked(routineRepository.findOfTrainerForPdf).mockResolvedValue(routineEntity() as never);

    const res = await request(app)
      .get(`/api/trainer/routines/${ROUTINE_ID}/pdf`)
      .set('Authorization', bearer('TRAINER', TRAINER_ID))
      .buffer(true)
      .parse(binaryParser);

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('application/pdf');
    expect(res.headers['content-disposition']).toBe(
      'attachment; filename="rutina-fuerza-perez.pdf"',
    );
    expect((res.body as Buffer).subarray(0, 5).toString()).toBe('%PDF-');
  });
});
