import { beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import type { Role } from '@prisma/client';
import { createApp } from '../../../../src/app.js';
import { signAccessToken } from '../../../../src/lib/jwt.js';
import { userRepository } from '../../../../src/modules/users/users.repository.js';

// Reemplazamos el repository: estos tests prueban HTTP, no la base.
vi.mock('../../../../src/modules/users/users.repository.js', () => ({
  userRepository: {
    findMany: vi.fn(),
    findById: vi.fn(),
    findByEmail: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    updateStatus: vi.fn(),
  },
}));

const USER_ID = '3f1c2b8e-1d2a-4c3b-9e8f-0a1b2c3d4e5f';
const ACTOR_ID = '9a8b7c6d-1d2a-4c3b-9e8f-0a1b2c3d4e5f';

const inactive = {
  id: USER_ID,
  email: 'ana.perez@gymtonic.local',
  passwordHash: 'hash-secreto',
  firstName: 'Ana',
  lastName: 'Pérez',
  phone: null,
  role: 'MEMBER',
  status: 'INACTIVE',
  createdAt: new Date('2026-11-01T10:00:00.000Z'),
  updatedAt: new Date('2026-11-01T10:00:00.000Z'),
  deletedAt: null,
};

function bearer(role: Role): string {
  return `Bearer ${signAccessToken({ id: ACTOR_ID, role })}`;
}

describe('PATCH /api/admin/users/:id/status', () => {
  const app = createApp();

  beforeEach(() => vi.clearAllMocks());

  it('sin token responde 401', async () => {
    const res = await request(app)
      .patch(`/api/admin/users/${USER_ID}/status`)
      .send({ status: 'INACTIVE' });
    expect(res.status).toBe(401);
    expect(userRepository.updateStatus).not.toHaveBeenCalled();
  });

  it('con rol TRAINER responde 403', async () => {
    const res = await request(app)
      .patch(`/api/admin/users/${USER_ID}/status`)
      .set('Authorization', bearer('TRAINER'))
      .send({ status: 'INACTIVE' });
    expect(res.status).toBe(403);
    expect(userRepository.updateStatus).not.toHaveBeenCalled();
  });

  it('con un id que no es UUID responde 400', async () => {
    const res = await request(app)
      .patch('/api/admin/users/123/status')
      .set('Authorization', bearer('ADMIN'))
      .send({ status: 'INACTIVE' });
    expect(res.status).toBe(400);
  });

  it('con un estado inválido responde 400', async () => {
    const res = await request(app)
      .patch(`/api/admin/users/${USER_ID}/status`)
      .set('Authorization', bearer('ADMIN'))
      .send({ status: 'SUSPENDED' });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(userRepository.updateStatus).not.toHaveBeenCalled();
  });

  it('si el usuario no existe responde 404', async () => {
    vi.mocked(userRepository.updateStatus).mockResolvedValue(null);

    const res = await request(app)
      .patch(`/api/admin/users/${USER_ID}/status`)
      .set('Authorization', bearer('ADMIN'))
      .send({ status: 'INACTIVE' });

    expect(res.status).toBe(404);
  });

  it('un admin que intenta desactivar su propia cuenta recibe 403', async () => {
    const res = await request(app)
      .patch(`/api/admin/users/${ACTOR_ID}/status`)
      .set('Authorization', bearer('ADMIN'))
      .send({ status: 'INACTIVE' });

    expect(res.status).toBe(403);
    expect(userRepository.updateStatus).not.toHaveBeenCalled();
  });

  it('ADMIN cambia el estado: responde 200 sin datos sensibles y registra al actor', async () => {
    vi.mocked(userRepository.updateStatus).mockResolvedValue(inactive as never);

    const res = await request(app)
      .patch(`/api/admin/users/${USER_ID}/status`)
      .set('Authorization', bearer('ADMIN'))
      .send({ status: 'INACTIVE' });

    expect(res.status).toBe(200);
    expect(res.body.status).toBe('INACTIVE');
    expect(res.body).not.toHaveProperty('passwordHash');
    expect(res.body).not.toHaveProperty('deletedAt');
    expect(userRepository.updateStatus).toHaveBeenCalledWith(USER_ID, 'INACTIVE', ACTOR_ID);
  });
});
