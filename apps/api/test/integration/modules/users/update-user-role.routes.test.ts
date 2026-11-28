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
    updateRole: vi.fn(),
    softDelete: vi.fn(),
  },
}));

const USER_ID = '3f1c2b8e-1d2a-4c3b-9e8f-0a1b2c3d4e5f';
const ACTOR_ID = '9a8b7c6d-1d2a-4c3b-9e8f-0a1b2c3d4e5f';

const trainer = {
  id: USER_ID,
  email: 'ana.perez@gymtonic.local',
  passwordHash: 'hash-secreto',
  firstName: 'Ana',
  lastName: 'Pérez',
  phone: null,
  role: 'TRAINER',
  status: 'ACTIVE',
  createdAt: new Date('2026-11-01T10:00:00.000Z'),
  updatedAt: new Date('2026-11-02T10:00:00.000Z'),
  deletedAt: null,
};

function bearer(role: Role): string {
  return `Bearer ${signAccessToken({ id: ACTOR_ID, role })}`;
}

describe('PATCH /api/admin/users/:id/role', () => {
  const app = createApp();

  beforeEach(() => vi.clearAllMocks());

  it('sin token responde 401', async () => {
    const res = await request(app)
      .patch(`/api/admin/users/${USER_ID}/role`)
      .send({ role: 'TRAINER' });
    expect(res.status).toBe(401);
    expect(userRepository.updateRole).not.toHaveBeenCalled();
  });

  it('con rol TRAINER responde 403', async () => {
    const res = await request(app)
      .patch(`/api/admin/users/${USER_ID}/role`)
      .set('Authorization', bearer('TRAINER'))
      .send({ role: 'ADMIN' });
    expect(res.status).toBe(403);
    expect(userRepository.updateRole).not.toHaveBeenCalled();
  });

  it('con un id que no es UUID responde 400', async () => {
    const res = await request(app)
      .patch('/api/admin/users/123/role')
      .set('Authorization', bearer('ADMIN'))
      .send({ role: 'TRAINER' });
    expect(res.status).toBe(400);
  });

  it('con un rol inválido responde 400', async () => {
    const res = await request(app)
      .patch(`/api/admin/users/${USER_ID}/role`)
      .set('Authorization', bearer('ADMIN'))
      .send({ role: 'SUPERUSER' });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(userRepository.updateRole).not.toHaveBeenCalled();
  });

  it('si el usuario no existe responde 404', async () => {
    vi.mocked(userRepository.updateRole).mockResolvedValue(null);

    const res = await request(app)
      .patch(`/api/admin/users/${USER_ID}/role`)
      .set('Authorization', bearer('ADMIN'))
      .send({ role: 'TRAINER' });

    expect(res.status).toBe(404);
  });

  it('un admin que intenta quitarse su propio rol recibe 403', async () => {
    const res = await request(app)
      .patch(`/api/admin/users/${ACTOR_ID}/role`)
      .set('Authorization', bearer('ADMIN'))
      .send({ role: 'MEMBER' });

    expect(res.status).toBe(403);
    expect(userRepository.updateRole).not.toHaveBeenCalled();
  });

  it('ADMIN cambia el rol: responde 200 sin datos sensibles y registra al actor', async () => {
    vi.mocked(userRepository.updateRole).mockResolvedValue(trainer as never);

    const res = await request(app)
      .patch(`/api/admin/users/${USER_ID}/role`)
      .set('Authorization', bearer('ADMIN'))
      .send({ role: 'TRAINER' });

    expect(res.status).toBe(200);
    expect(res.body.role).toBe('TRAINER');
    expect(res.body).not.toHaveProperty('passwordHash');
    expect(res.body).not.toHaveProperty('deletedAt');
    expect(userRepository.updateRole).toHaveBeenCalledWith(USER_ID, 'TRAINER', ACTOR_ID);
  });
});
