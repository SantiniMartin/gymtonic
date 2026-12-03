import { beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import type { Role } from '@prisma/client';
import { createApp } from '../../../../src/app.js';
import { signAccessToken } from '../../../../src/lib/jwt.js';
import type {
  StudentDetailEntity,
  StudentListEntity,
} from '../../../../src/modules/trainer-students/trainer-students.dto.js';
import { trainerStudentRepository } from '../../../../src/modules/trainer-students/trainer-students.repository.js';

// Reemplazamos el repository: estos tests prueban HTTP, no la base.
vi.mock('../../../../src/modules/trainer-students/trainer-students.repository.js', () => ({
  trainerStudentRepository: { findStudents: vi.fn(), findStudentDetail: vi.fn() },
}));

const TRAINER_ID = '9a8b7c6d-1d2a-4c3b-9e8f-0a1b2c3d4e5f';
const STUDENT_ID = '3f1c2b8e-1d2a-4c3b-9e8f-0a1b2c3d4e5f';
const OTHER_ID = '5d4c3b2a-1d2a-4c3b-9e8f-0a1b2c3d4e5f';

const user = {
  firstName: 'Juan',
  lastName: 'Pérez',
  email: 'juan.perez@gymtonic.local',
  phone: null,
};

const listItem: StudentListEntity = {
  userId: STUDENT_ID,
  user,
  routines: [{ id: 'r-1', name: 'Fuerza A' }],
  accessLogs: [{ scannedAt: new Date('2026-11-20T10:30:00.000Z') }],
  _count: { invoices: 0 },
};

const detail: StudentDetailEntity = {
  userId: STUDENT_ID,
  birthDate: new Date('1995-04-12T00:00:00.000Z'),
  membershipStartDate: new Date('2026-01-15T00:00:00.000Z'),
  user,
  schedules: [{ id: 's-1', dayOfWeek: 1, startTime: '08:00', endTime: '09:30' }],
  progress: [
    {
      id: 'p-1',
      date: new Date('2026-10-01T00:00:00.000Z'),
      weightKg: { toNumber: () => 78.5 },
      heightCm: { toNumber: () => 176 },
      age: 31,
      notes: null,
    },
  ],
  routines: [
    {
      id: 'r-1',
      name: 'Fuerza A',
      description: null,
      startDate: new Date('2026-10-15T00:00:00.000Z'),
      endDate: null,
      active: true,
    },
  ],
  accessLogs: [{ scannedAt: new Date('2026-11-20T10:30:00.000Z') }],
  _count: { invoices: 1 },
};

function bearer(role: Role = 'TRAINER'): string {
  return `Bearer ${signAccessToken({ id: TRAINER_ID, role })}`;
}

const app = createApp();

beforeEach(() => vi.clearAllMocks());

describe('GET /api/trainer/students', () => {
  it('sin token responde 401', async () => {
    const res = await request(app).get('/api/trainer/students');

    expect(res.status).toBe(401);
    expect(trainerStudentRepository.findStudents).not.toHaveBeenCalled();
  });

  it.each(['MEMBER', 'ADMIN'] as const)('con rol %s responde 403', async (role) => {
    const res = await request(app).get('/api/trainer/students').set('Authorization', bearer(role));

    expect(res.status).toBe(403);
    expect(trainerStudentRepository.findStudents).not.toHaveBeenCalled();
  });

  it('lista los alumnos del entrenador con último ingreso, rutina activa y estado de cuota', async () => {
    vi.mocked(trainerStudentRepository.findStudents).mockResolvedValue({
      items: [listItem],
      total: 1,
    });

    const res = await request(app).get('/api/trainer/students').set('Authorization', bearer());

    expect(res.status).toBe(200);
    expect(res.body.total).toBe(1);
    expect(res.body.items[0]).toMatchObject({
      id: STUDENT_ID,
      fullName: 'Juan Pérez',
      lastAccessAt: '2026-11-20T10:30:00.000Z',
      activeRoutine: { id: 'r-1', name: 'Fuerza A' },
      feeStatus: 'UP_TO_DATE',
      overdueInvoices: 0,
    });
    expect(res.body.items[0]).not.toHaveProperty('userId');
    expect(res.body.items[0]).not.toHaveProperty('qrSecret');
  });

  it('pasa la búsqueda y la paginación al repository', async () => {
    vi.mocked(trainerStudentRepository.findStudents).mockResolvedValue({ items: [], total: 0 });

    const res = await request(app)
      .get('/api/trainer/students?search=juan&page=2&pageSize=5')
      .set('Authorization', bearer());

    expect(res.status).toBe(200);
    expect(trainerStudentRepository.findStudents).toHaveBeenCalledWith({
      trainerId: TRAINER_ID,
      search: 'juan',
      skip: 5,
      take: 5,
    });
  });

  it('el entrenador sale del token: un trainerId en la query se ignora', async () => {
    vi.mocked(trainerStudentRepository.findStudents).mockResolvedValue({ items: [], total: 0 });

    await request(app)
      .get(`/api/trainer/students?trainerId=${OTHER_ID}`)
      .set('Authorization', bearer());

    expect(trainerStudentRepository.findStudents).toHaveBeenCalledWith(
      expect.objectContaining({ trainerId: TRAINER_ID }),
    );
  });

  it('con una página inválida responde 400', async () => {
    const res = await request(app)
      .get('/api/trainer/students?page=0')
      .set('Authorization', bearer());

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(trainerStudentRepository.findStudents).not.toHaveBeenCalled();
  });
});

describe('GET /api/trainer/students/:id', () => {
  it('sin token responde 401', async () => {
    const res = await request(app).get(`/api/trainer/students/${STUDENT_ID}`);

    expect(res.status).toBe(401);
    expect(trainerStudentRepository.findStudentDetail).not.toHaveBeenCalled();
  });

  it.each(['MEMBER', 'ADMIN'] as const)('con rol %s responde 403', async (role) => {
    const res = await request(app)
      .get(`/api/trainer/students/${STUDENT_ID}`)
      .set('Authorization', bearer(role));

    expect(res.status).toBe(403);
    expect(trainerStudentRepository.findStudentDetail).not.toHaveBeenCalled();
  });

  it('con un id que no es UUID responde 400', async () => {
    const res = await request(app).get('/api/trainer/students/123').set('Authorization', bearer());

    expect(res.status).toBe(400);
    expect(trainerStudentRepository.findStudentDetail).not.toHaveBeenCalled();
  });

  it('si el alumno es de otro entrenador, no existe o fue eliminado responde 404', async () => {
    vi.mocked(trainerStudentRepository.findStudentDetail).mockResolvedValue(null);

    const res = await request(app)
      .get(`/api/trainer/students/${OTHER_ID}`)
      .set('Authorization', bearer());

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
    expect(trainerStudentRepository.findStudentDetail).toHaveBeenCalledWith(TRAINER_ID, OTHER_ID);
  });

  it('devuelve el detalle con horarios, progreso, rutinas y estado de cuota', async () => {
    vi.mocked(trainerStudentRepository.findStudentDetail).mockResolvedValue(detail);

    const res = await request(app)
      .get(`/api/trainer/students/${STUDENT_ID}`)
      .set('Authorization', bearer());

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      id: STUDENT_ID,
      fullName: 'Juan Pérez',
      birthDate: '1995-04-12',
      feeStatus: 'IN_DEBT',
      overdueInvoices: 1,
      activeRoutine: { id: 'r-1', name: 'Fuerza A', active: true },
      schedules: [{ id: 's-1', dayOfWeek: 1, startTime: '08:00', endTime: '09:30' }],
      progress: [{ id: 'p-1', date: '2026-10-01', weightKg: 78.5, heightCm: 176, age: 31 }],
    });
    expect(res.body.routines).toHaveLength(1);
    expect(res.body).not.toHaveProperty('userId');
    expect(res.body).not.toHaveProperty('qrSecret');
    expect(res.body).not.toHaveProperty('passwordHash');
    expect(trainerStudentRepository.findStudentDetail).toHaveBeenCalledWith(TRAINER_ID, STUDENT_ID);
  });
});
