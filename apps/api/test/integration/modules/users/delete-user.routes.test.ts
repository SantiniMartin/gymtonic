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
    softDelete: vi.fn(),
  },
}));

const USER_ID = '3f1c2b8e-1d2a-4c3b-9e8f-0a1b2c3d4e5f';
const ACTOR_ID = '9a8b7c6d-1d2a-4c3b-9e8f-0a1b2c3d4e5f';

const deleted = {
  id: USER_ID,
  email: 'ana.perez@gymtonic.local',
  passwordHash: 'hash-secreto',
  firstName: 'Ana',
  lastName: 'Pérez',
  phone: null,
  role: 'MEMBER',
  status: 'ACTIVE',
  createdAt: new Date('2026-11-01T10:00:00.000Z'),
  updatedAt: new Date('2026-11-02T10:00:00.000Z'),
  deletedAt: new Date('2026-11-02T10:00:00.000Z'),
};

function bearer(role: Role): string {
  return `Bearer ${signAccessToken({ id: ACTOR_ID, role })}`;
}

describe('DELETE /api/admin/users/:id', () => {
  const app = createApp();

  beforeEach(() => vi.clearAllMocks());

  it('sin token responde 401', async () => {
    const res = await request(app).delete(`/api/admin/users/${USER_ID}`);
    expect(res.status).toBe(401);
    expect(userRepository.softDelete).not.toHaveBeenCalled();
  });

  it('con rol TRAINER responde 403', async () => {
    const res = await request(app)
      .delete(`/api/admin/users/${USER_ID}`)
      .set('Authorization', bearer('TRAINER'));
    expect(res.status).toBe(403);
    expect(userRepository.softDelete).not.toHaveBeenCalled();
  });

  it('con un id que no es UUID responde 400', async () => {
    const res = await request(app)
      .delete('/api/admin/users/123')
      .set('Authorization', bearer('ADMIN'));
    expect(res.status).toBe(400);
    expect(userRepository.softDelete).not.toHaveBeenCalled();
  });

  it('si el usuario no existe responde 404', async () => {
    vi.mocked(userRepository.softDelete).mockResolvedValue(null);

    const res = await request(app)
      .delete(`/api/admin/users/${USER_ID}`)
      .set('Authorization', bearer('ADMIN'));

    expect(res.status).toBe(404);
  });

  it('un admin que intenta eliminar su propia cuenta recibe 403', async () => {
    const res = await request(app)
      .delete(`/api/admin/users/${ACTOR_ID}`)
      .set('Authorization', bearer('ADMIN'));

    expect(res.status).toBe(403);
    expect(userRepository.softDelete).not.toHaveBeenCalled();
  });

  it('ADMIN elimina: responde 204 sin contenido y registra al actor', async () => {
    vi.mocked(userRepository.softDelete).mockResolvedValue(deleted as never);

    const res = await request(app)
      .delete(`/api/admin/users/${USER_ID}`)
      .set('Authorization', bearer('ADMIN'));

    expect(res.status).toBe(204);
    expect(res.text).toBe('');
    expect(userRepository.softDelete).toHaveBeenCalledWith(USER_ID, ACTOR_ID);
  });
});
