import { beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import type { Role } from '@prisma/client';
import { createApp } from '../../../../src/app.js';
import { signAccessToken } from '../../../../src/lib/jwt.js';
import { memberRepository } from '../../../../src/modules/members/members.repository.js';
import { scheduleRepository } from '../../../../src/modules/schedules/schedules.repository.js';

// Reemplazamos los repositories: estos tests prueban HTTP, no la base.
vi.mock('../../../../src/modules/members/members.repository.js', () => ({
  memberRepository: {
    findOnboardingStatus: vi.fn(),
  },
}));

vi.mock('../../../../src/modules/schedules/schedules.repository.js', () => ({
  scheduleRepository: {
    findByMember: vi.fn(),
    findOwned: vi.fn(),
    findOverlapping: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  },
}));

const MEMBER_ID = '9a8b7c6d-1d2a-4c3b-9e8f-0a1b2c3d4e5f';
const SCHEDULE_ID = '3f1c2b8e-1d2a-4c3b-9e8f-0a1b2c3d4e5f';
const OTHER_ID = '5d4c3b2a-1d2a-4c3b-9e8f-0a1b2c3d4e5f';

const monday = {
  id: SCHEDULE_ID,
  memberId: MEMBER_ID,
  dayOfWeek: 1,
  startTime: '08:00',
  endTime: '09:30',
  createdAt: new Date('2026-11-01T10:00:00.000Z'),
  updatedAt: new Date('2026-11-01T10:00:00.000Z'),
};

const body = { dayOfWeek: 1, startTime: '08:00', endTime: '09:30' };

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

describe('GET /api/me/schedules', () => {
  it('sin token responde 401', async () => {
    const res = await request(app).get('/api/me/schedules');

    expect(res.status).toBe(401);
    expect(scheduleRepository.findByMember).not.toHaveBeenCalled();
  });

  it('si el alumno no completó el onboarding responde 403 ONBOARDING_REQUIRED', async () => {
    vi.mocked(memberRepository.findOnboardingStatus).mockResolvedValue({
      onboardingCompleted: false,
    });

    const res = await request(app).get('/api/me/schedules').set('Authorization', bearer());

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('ONBOARDING_REQUIRED');
    expect(scheduleRepository.findByMember).not.toHaveBeenCalled();
  });

  it.each(['ADMIN', 'TRAINER'] as const)('con rol %s responde 403', async (role) => {
    const res = await request(app).get('/api/me/schedules').set('Authorization', bearer(role));

    expect(res.status).toBe(403);
    expect(scheduleRepository.findByMember).not.toHaveBeenCalled();
  });

  it('lista los horarios del alumno logueado, sin exponer el dueño', async () => {
    vi.mocked(scheduleRepository.findByMember).mockResolvedValue([monday] as never);

    const res = await request(app).get('/api/me/schedules').set('Authorization', bearer());

    expect(res.status).toBe(200);
    expect(res.body).toEqual([
      { id: SCHEDULE_ID, dayOfWeek: 1, startTime: '08:00', endTime: '09:30' },
    ]);
    expect(scheduleRepository.findByMember).toHaveBeenCalledWith(MEMBER_ID);
  });
});

describe('POST /api/me/schedules', () => {
  it('sin token responde 401', async () => {
    const res = await request(app).post('/api/me/schedules').send(body);

    expect(res.status).toBe(401);
    expect(scheduleRepository.create).not.toHaveBeenCalled();
  });

  it.each(['ADMIN', 'TRAINER'] as const)('con rol %s responde 403', async (role) => {
    const res = await request(app)
      .post('/api/me/schedules')
      .set('Authorization', bearer(role))
      .send(body);

    expect(res.status).toBe(403);
    expect(scheduleRepository.create).not.toHaveBeenCalled();
  });

  it('con datos inválidos responde 400', async () => {
    const res = await request(app)
      .post('/api/me/schedules')
      .set('Authorization', bearer())
      .send({ dayOfWeek: 9, startTime: '10:00', endTime: '09:00' });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(scheduleRepository.create).not.toHaveBeenCalled();
  });

  it('si se superpone con otro horario responde 409', async () => {
    vi.mocked(scheduleRepository.findOverlapping).mockResolvedValue(monday as never);

    const res = await request(app)
      .post('/api/me/schedules')
      .set('Authorization', bearer())
      .send(body);

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('CONFLICT');
    expect(scheduleRepository.create).not.toHaveBeenCalled();
  });

  it('crea el horario: responde 201 y lo asocia al alumno del token', async () => {
    vi.mocked(scheduleRepository.findOverlapping).mockResolvedValue(null);
    vi.mocked(scheduleRepository.create).mockResolvedValue(monday as never);

    const res = await request(app)
      .post('/api/me/schedules')
      .set('Authorization', bearer())
      .send(body);

    expect(res.status).toBe(201);
    expect(res.body).toEqual({
      id: SCHEDULE_ID,
      dayOfWeek: 1,
      startTime: '08:00',
      endTime: '09:30',
    });
    expect(scheduleRepository.create).toHaveBeenCalledWith(
      MEMBER_ID,
      expect.objectContaining(body),
    );
  });

  it('ignora un memberId ajeno que venga en el body', async () => {
    vi.mocked(scheduleRepository.findOverlapping).mockResolvedValue(null);
    vi.mocked(scheduleRepository.create).mockResolvedValue(monday as never);

    await request(app)
      .post('/api/me/schedules')
      .set('Authorization', bearer())
      .send({ ...body, memberId: OTHER_ID });

    const [memberId, data] = vi.mocked(scheduleRepository.create).mock.calls[0]!;
    expect(memberId).toBe(MEMBER_ID);
    expect(data).not.toHaveProperty('memberId');
  });
});

describe('PUT /api/me/schedules/:id', () => {
  it('sin token responde 401', async () => {
    const res = await request(app).put(`/api/me/schedules/${SCHEDULE_ID}`).send(body);

    expect(res.status).toBe(401);
    expect(scheduleRepository.update).not.toHaveBeenCalled();
  });

  it('con rol ADMIN responde 403', async () => {
    const res = await request(app)
      .put(`/api/me/schedules/${SCHEDULE_ID}`)
      .set('Authorization', bearer('ADMIN'))
      .send(body);

    expect(res.status).toBe(403);
    expect(scheduleRepository.update).not.toHaveBeenCalled();
  });

  it('con un id que no es UUID responde 400', async () => {
    const res = await request(app)
      .put('/api/me/schedules/123')
      .set('Authorization', bearer())
      .send(body);

    expect(res.status).toBe(400);
  });

  it('con datos inválidos responde 400', async () => {
    const res = await request(app)
      .put(`/api/me/schedules/${SCHEDULE_ID}`)
      .set('Authorization', bearer())
      .send({ dayOfWeek: 1, startTime: 'ocho', endTime: '09:00' });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(scheduleRepository.update).not.toHaveBeenCalled();
  });

  it('si el horario no existe o es de otro alumno responde 404', async () => {
    vi.mocked(scheduleRepository.findOwned).mockResolvedValue(null);

    const res = await request(app)
      .put(`/api/me/schedules/${OTHER_ID}`)
      .set('Authorization', bearer())
      .send(body);

    expect(res.status).toBe(404);
    expect(scheduleRepository.findOwned).toHaveBeenCalledWith(OTHER_ID, MEMBER_ID);
    expect(scheduleRepository.update).not.toHaveBeenCalled();
  });

  it('si el nuevo horario se superpone con otro responde 409', async () => {
    vi.mocked(scheduleRepository.findOwned).mockResolvedValue(monday as never);
    vi.mocked(scheduleRepository.findOverlapping).mockResolvedValue({
      ...monday,
      id: OTHER_ID,
    } as never);

    const res = await request(app)
      .put(`/api/me/schedules/${SCHEDULE_ID}`)
      .set('Authorization', bearer())
      .send(body);

    expect(res.status).toBe(409);
    expect(scheduleRepository.update).not.toHaveBeenCalled();
  });

  it('edita el horario: responde 200 con los datos nuevos', async () => {
    const updated = { ...monday, startTime: '09:00', endTime: '10:30' };
    vi.mocked(scheduleRepository.findOwned).mockResolvedValue(monday as never);
    vi.mocked(scheduleRepository.findOverlapping).mockResolvedValue(null);
    vi.mocked(scheduleRepository.update).mockResolvedValue(updated as never);

    const res = await request(app)
      .put(`/api/me/schedules/${SCHEDULE_ID}`)
      .set('Authorization', bearer())
      .send({ ...body, startTime: '09:00', endTime: '10:30' });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      id: SCHEDULE_ID,
      dayOfWeek: 1,
      startTime: '09:00',
      endTime: '10:30',
    });
    expect(scheduleRepository.findOverlapping).toHaveBeenCalledWith(
      MEMBER_ID,
      expect.objectContaining({ startTime: '09:00', endTime: '10:30' }),
      SCHEDULE_ID,
    );
  });
});

describe('DELETE /api/me/schedules/:id', () => {
  it('sin token responde 401', async () => {
    const res = await request(app).delete(`/api/me/schedules/${SCHEDULE_ID}`);

    expect(res.status).toBe(401);
    expect(scheduleRepository.delete).not.toHaveBeenCalled();
  });

  it('con rol TRAINER responde 403', async () => {
    const res = await request(app)
      .delete(`/api/me/schedules/${SCHEDULE_ID}`)
      .set('Authorization', bearer('TRAINER'));

    expect(res.status).toBe(403);
    expect(scheduleRepository.delete).not.toHaveBeenCalled();
  });

  it('con un id que no es UUID responde 400', async () => {
    const res = await request(app).delete('/api/me/schedules/123').set('Authorization', bearer());

    expect(res.status).toBe(400);
    expect(scheduleRepository.delete).not.toHaveBeenCalled();
  });

  it('si el horario no existe o es de otro alumno responde 404', async () => {
    vi.mocked(scheduleRepository.findOwned).mockResolvedValue(null);

    const res = await request(app)
      .delete(`/api/me/schedules/${OTHER_ID}`)
      .set('Authorization', bearer());

    expect(res.status).toBe(404);
    expect(scheduleRepository.delete).not.toHaveBeenCalled();
  });

  it('elimina el horario: responde 204 sin contenido', async () => {
    vi.mocked(scheduleRepository.findOwned).mockResolvedValue(monday as never);
    vi.mocked(scheduleRepository.delete).mockResolvedValue(undefined);

    const res = await request(app)
      .delete(`/api/me/schedules/${SCHEDULE_ID}`)
      .set('Authorization', bearer());

    expect(res.status).toBe(204);
    expect(res.text).toBe('');
    expect(scheduleRepository.delete).toHaveBeenCalledWith(SCHEDULE_ID);
  });
});
