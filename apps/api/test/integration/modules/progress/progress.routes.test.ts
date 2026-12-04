import { beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import type { Role } from '@prisma/client';
import { createApp } from '../../../../src/app.js';
import { signAccessToken } from '../../../../src/lib/jwt.js';
import { progressRepository } from '../../../../src/modules/progress/progress.repository.js';

// Reemplazamos el repository: estos tests prueban HTTP, no la base.
vi.mock('../../../../src/modules/progress/progress.repository.js', () => ({
  progressRepository: {
    findByMember: vi.fn(),
    findOwned: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
    findProfile: vi.fn(),
    updateBirthDate: vi.fn(),
  },
}));

const MEMBER_ID = '9a8b7c6d-1d2a-4c3b-9e8f-0a1b2c3d4e5f';
const ENTRY_ID = '3f1c2b8e-1d2a-4c3b-9e8f-0a1b2c3d4e5f';
const OTHER_ID = '5d4c3b2a-1d2a-4c3b-9e8f-0a1b2c3d4e5f';

const BIRTH_DATE = new Date('1995-04-12T00:00:00.000Z');

function entity(overrides: Record<string, unknown> = {}) {
  return {
    id: ENTRY_ID,
    memberId: MEMBER_ID,
    date: new Date('2026-06-01T00:00:00.000Z'),
    weightKg: { toNumber: () => 78.5 },
    heightCm: { toNumber: () => 176 },
    age: 31,
    notes: null,
    createdAt: new Date('2026-06-01T10:00:00.000Z'),
    ...overrides,
  };
}

const body = { date: '2026-06-01', weightKg: 78.5, heightCm: 176 };

function bearer(role: Role = 'MEMBER'): string {
  return `Bearer ${signAccessToken({ id: MEMBER_ID, role })}`;
}

const app = createApp();

beforeEach(() => vi.clearAllMocks());

describe('GET /api/me/progress', () => {
  it('sin token responde 401', async () => {
    const res = await request(app).get('/api/me/progress');

    expect(res.status).toBe(401);
    expect(progressRepository.findByMember).not.toHaveBeenCalled();
  });

  it.each(['ADMIN', 'TRAINER'] as const)('con rol %s responde 403', async (role) => {
    const res = await request(app).get('/api/me/progress').set('Authorization', bearer(role));

    expect(res.status).toBe(403);
    expect(progressRepository.findByMember).not.toHaveBeenCalled();
  });

  it('devuelve la serie del alumno logueado con el IMC, sin exponer el dueño', async () => {
    vi.mocked(progressRepository.findByMember).mockResolvedValue([entity()] as never);

    const res = await request(app).get('/api/me/progress').set('Authorization', bearer());

    expect(res.status).toBe(200);
    expect(res.body).toEqual([
      {
        id: ENTRY_ID,
        date: '2026-06-01',
        weightKg: 78.5,
        heightCm: 176,
        age: 31,
        bmi: 25.3,
        notes: null,
      },
    ]);
    expect(progressRepository.findByMember).toHaveBeenCalledWith({
      memberId: MEMBER_ID,
      from: undefined,
      to: undefined,
    });
  });

  it('pasa el rango de fechas al repository', async () => {
    vi.mocked(progressRepository.findByMember).mockResolvedValue([]);

    const res = await request(app)
      .get('/api/me/progress?from=2026-01-01&to=2026-06-30')
      .set('Authorization', bearer());

    expect(res.status).toBe(200);
    expect(progressRepository.findByMember).toHaveBeenCalledWith({
      memberId: MEMBER_ID,
      from: new Date('2026-01-01T00:00:00.000Z'),
      to: new Date('2026-06-30T00:00:00.000Z'),
    });
  });

  it('con una fecha inválida o un rango invertido responde 400', async () => {
    const invalid = await request(app)
      .get('/api/me/progress?from=ayer')
      .set('Authorization', bearer());
    const inverted = await request(app)
      .get('/api/me/progress?from=2026-06-30&to=2026-01-01')
      .set('Authorization', bearer());

    expect(invalid.status).toBe(400);
    expect(invalid.body.error.code).toBe('VALIDATION_ERROR');
    expect(inverted.status).toBe(400);
    expect(progressRepository.findByMember).not.toHaveBeenCalled();
  });
});

describe('POST /api/me/progress', () => {
  it('sin token responde 401', async () => {
    const res = await request(app).post('/api/me/progress').send(body);

    expect(res.status).toBe(401);
    expect(progressRepository.create).not.toHaveBeenCalled();
  });

  it.each(['ADMIN', 'TRAINER'] as const)('con rol %s responde 403', async (role) => {
    const res = await request(app)
      .post('/api/me/progress')
      .set('Authorization', bearer(role))
      .send(body);

    expect(res.status).toBe(403);
    expect(progressRepository.create).not.toHaveBeenCalled();
  });

  it('con datos fuera de rango responde 400', async () => {
    const res = await request(app)
      .post('/api/me/progress')
      .set('Authorization', bearer())
      .send({ weightKg: 5, heightCm: 900 });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.details).toHaveLength(2);
    expect(progressRepository.create).not.toHaveBeenCalled();
  });

  it('con una fecha futura responde 400', async () => {
    const res = await request(app)
      .post('/api/me/progress')
      .set('Authorization', bearer())
      .send({ ...body, date: '2999-01-01' });

    expect(res.status).toBe(400);
    expect(progressRepository.create).not.toHaveBeenCalled();
  });

  it('crea el registro: responde 201, calcula la edad y la asocia al alumno del token', async () => {
    vi.mocked(progressRepository.findProfile).mockResolvedValue({ birthDate: BIRTH_DATE });
    vi.mocked(progressRepository.create).mockResolvedValue(entity() as never);

    const res = await request(app)
      .post('/api/me/progress')
      .set('Authorization', bearer())
      .send(body);

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ id: ENTRY_ID, date: '2026-06-01', age: 31, bmi: 25.3 });
    expect(res.body).not.toHaveProperty('memberId');
    expect(progressRepository.create).toHaveBeenCalledWith(
      MEMBER_ID,
      expect.objectContaining({ weightKg: 78.5, heightCm: 176, age: 31 }),
    );
  });

  it('ignora la edad y el dueño que vengan en el body', async () => {
    vi.mocked(progressRepository.findProfile).mockResolvedValue({ birthDate: BIRTH_DATE });
    vi.mocked(progressRepository.create).mockResolvedValue(entity() as never);

    await request(app)
      .post('/api/me/progress')
      .set('Authorization', bearer())
      .send({ ...body, age: 99, memberId: OTHER_ID });

    const [memberId, data] = vi.mocked(progressRepository.create).mock.calls[0]!;
    expect(memberId).toBe(MEMBER_ID);
    expect(data.age).toBe(31);
    expect(data).not.toHaveProperty('memberId');
  });

  it('si el alumno no tiene perfil responde 404', async () => {
    vi.mocked(progressRepository.findProfile).mockResolvedValue(null);

    const res = await request(app)
      .post('/api/me/progress')
      .set('Authorization', bearer())
      .send(body);

    expect(res.status).toBe(404);
    expect(progressRepository.create).not.toHaveBeenCalled();
  });
});

describe('PUT /api/me/progress/:id', () => {
  it('sin token responde 401', async () => {
    const res = await request(app).put(`/api/me/progress/${ENTRY_ID}`).send(body);

    expect(res.status).toBe(401);
    expect(progressRepository.update).not.toHaveBeenCalled();
  });

  it('con rol ADMIN responde 403', async () => {
    const res = await request(app)
      .put(`/api/me/progress/${ENTRY_ID}`)
      .set('Authorization', bearer('ADMIN'))
      .send(body);

    expect(res.status).toBe(403);
    expect(progressRepository.update).not.toHaveBeenCalled();
  });

  it('con un id que no es UUID responde 400', async () => {
    const res = await request(app)
      .put('/api/me/progress/123')
      .set('Authorization', bearer())
      .send(body);

    expect(res.status).toBe(400);
  });

  it('con datos inválidos responde 400', async () => {
    const res = await request(app)
      .put(`/api/me/progress/${ENTRY_ID}`)
      .set('Authorization', bearer())
      .send({ notes: 'solo una nota' });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(progressRepository.update).not.toHaveBeenCalled();
  });

  it('si el registro no existe o es de otro alumno responde 404', async () => {
    vi.mocked(progressRepository.findOwned).mockResolvedValue(null);

    const res = await request(app)
      .put(`/api/me/progress/${OTHER_ID}`)
      .set('Authorization', bearer())
      .send(body);

    expect(res.status).toBe(404);
    expect(progressRepository.findOwned).toHaveBeenCalledWith(OTHER_ID, MEMBER_ID);
    expect(progressRepository.update).not.toHaveBeenCalled();
  });

  it('edita el registro: responde 200 con los datos nuevos', async () => {
    vi.mocked(progressRepository.findOwned).mockResolvedValue(entity() as never);
    vi.mocked(progressRepository.findProfile).mockResolvedValue({ birthDate: BIRTH_DATE });
    vi.mocked(progressRepository.update).mockResolvedValue(
      entity({ weightKg: { toNumber: () => 80 } }) as never,
    );

    const res = await request(app)
      .put(`/api/me/progress/${ENTRY_ID}`)
      .set('Authorization', bearer())
      .send({ ...body, weightKg: 80 });

    expect(res.status).toBe(200);
    expect(res.body.weightKg).toBe(80);
    expect(res.body).not.toHaveProperty('memberId');
    expect(progressRepository.update).toHaveBeenCalledWith(
      ENTRY_ID,
      expect.objectContaining({ weightKg: 80, age: 31 }),
    );
  });
});

describe('DELETE /api/me/progress/:id', () => {
  it('sin token responde 401', async () => {
    const res = await request(app).delete(`/api/me/progress/${ENTRY_ID}`);

    expect(res.status).toBe(401);
    expect(progressRepository.delete).not.toHaveBeenCalled();
  });

  it('con rol TRAINER responde 403', async () => {
    const res = await request(app)
      .delete(`/api/me/progress/${ENTRY_ID}`)
      .set('Authorization', bearer('TRAINER'));

    expect(res.status).toBe(403);
    expect(progressRepository.delete).not.toHaveBeenCalled();
  });

  it('con un id que no es UUID responde 400', async () => {
    const res = await request(app).delete('/api/me/progress/123').set('Authorization', bearer());

    expect(res.status).toBe(400);
    expect(progressRepository.delete).not.toHaveBeenCalled();
  });

  it('si el registro no existe o es de otro alumno responde 404', async () => {
    vi.mocked(progressRepository.findOwned).mockResolvedValue(null);

    const res = await request(app)
      .delete(`/api/me/progress/${OTHER_ID}`)
      .set('Authorization', bearer());

    expect(res.status).toBe(404);
    expect(progressRepository.delete).not.toHaveBeenCalled();
  });

  it('elimina el registro: responde 204 sin contenido', async () => {
    vi.mocked(progressRepository.findOwned).mockResolvedValue(entity() as never);
    vi.mocked(progressRepository.delete).mockResolvedValue(undefined);

    const res = await request(app)
      .delete(`/api/me/progress/${ENTRY_ID}`)
      .set('Authorization', bearer());

    expect(res.status).toBe(204);
    expect(res.text).toBe('');
    expect(progressRepository.delete).toHaveBeenCalledWith(ENTRY_ID);
  });
});

describe('PATCH /api/me/profile', () => {
  it('sin token responde 401', async () => {
    const res = await request(app).patch('/api/me/profile').send({ birthDate: '1995-04-12' });

    expect(res.status).toBe(401);
    expect(progressRepository.updateBirthDate).not.toHaveBeenCalled();
  });

  it.each(['ADMIN', 'TRAINER'] as const)('con rol %s responde 403', async (role) => {
    const res = await request(app)
      .patch('/api/me/profile')
      .set('Authorization', bearer(role))
      .send({ birthDate: '1995-04-12' });

    expect(res.status).toBe(403);
    expect(progressRepository.updateBirthDate).not.toHaveBeenCalled();
  });

  it('sin birthDate o con un formato inválido responde 400', async () => {
    const missing = await request(app)
      .patch('/api/me/profile')
      .set('Authorization', bearer())
      .send({});
    const invalid = await request(app)
      .patch('/api/me/profile')
      .set('Authorization', bearer())
      .send({ birthDate: '12/04/1995' });

    expect(missing.status).toBe(400);
    expect(invalid.status).toBe(400);
    expect(invalid.body.error.code).toBe('VALIDATION_ERROR');
    expect(progressRepository.updateBirthDate).not.toHaveBeenCalled();
  });

  it('con una fecha de nacimiento futura responde 400', async () => {
    const res = await request(app)
      .patch('/api/me/profile')
      .set('Authorization', bearer())
      .send({ birthDate: '2999-01-01' });

    expect(res.status).toBe(400);
  });

  it('guarda la fecha de nacimiento del alumno del token y la devuelve', async () => {
    vi.mocked(progressRepository.findProfile).mockResolvedValue({ birthDate: null });
    vi.mocked(progressRepository.updateBirthDate).mockResolvedValue({ birthDate: BIRTH_DATE });

    const res = await request(app)
      .patch('/api/me/profile')
      .set('Authorization', bearer())
      .send({ birthDate: '1995-04-12' });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ birthDate: '1995-04-12' });
    expect(progressRepository.updateBirthDate).toHaveBeenCalledWith(MEMBER_ID, BIRTH_DATE);
  });

  it('con birthDate null borra la fecha de nacimiento', async () => {
    vi.mocked(progressRepository.findProfile).mockResolvedValue({ birthDate: BIRTH_DATE });
    vi.mocked(progressRepository.updateBirthDate).mockResolvedValue({ birthDate: null });

    const res = await request(app)
      .patch('/api/me/profile')
      .set('Authorization', bearer())
      .send({ birthDate: null });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ birthDate: null });
    expect(progressRepository.updateBirthDate).toHaveBeenCalledWith(MEMBER_ID, null);
  });

  it('si el alumno no tiene perfil responde 404', async () => {
    vi.mocked(progressRepository.findProfile).mockResolvedValue(null);

    const res = await request(app)
      .patch('/api/me/profile')
      .set('Authorization', bearer())
      .send({ birthDate: '1995-04-12' });

    expect(res.status).toBe(404);
    expect(progressRepository.updateBirthDate).not.toHaveBeenCalled();
  });
});
