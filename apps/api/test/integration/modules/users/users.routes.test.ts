import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../../../src/app.js';
import { signAccessToken } from '../../../../src/lib/jwt.js';
import type { UserWithProfiles } from '../../../../src/modules/users/users.dto.js';
import { userRepository } from '../../../../src/modules/users/users.repository.js';

/**
 * Flujo HTTP completo de /api/admin/users:
 * request → requireAuth → requireRole(ADMIN) → controller → DTO → service → repository (simulado).
 */
vi.mock('../../../../src/modules/users/users.repository.js', () => ({
  userRepository: {
    findMany: vi.fn(),
    findById: vi.fn(),
    findByEmail: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    changeRole: vi.fn(),
    changeStatus: vi.fn(),
    softDelete: vi.fn(),
  },
}));

const app = createApp();
const ADMIN_ID = '00000000-0000-4000-8000-000000000001';
const MEMBER_ID = '00000000-0000-4000-8000-000000000002';

const adminToken = signAccessToken({ id: ADMIN_ID, role: 'ADMIN' });
const trainerToken = signAccessToken({ id: MEMBER_ID, role: 'TRAINER' });

const member: UserWithProfiles = {
  id: MEMBER_ID,
  email: 'juan@gym.com',
  passwordHash: 'nunca-se-devuelve',
  firstName: 'Juan',
  lastName: 'Pérez',
  phone: null,
  role: 'MEMBER',
  status: 'ACTIVE',
  createdAt: new Date('2026-01-01'),
  updatedAt: new Date('2026-01-01'),
  deletedAt: null,
  memberProfile: {
    userId: MEMBER_ID,
    birthDate: null,
    trainerId: null,
    qrSecret: 'secreto',
    onboardingCompleted: false,
    membershipStartDate: new Date('2026-01-01'),
    createdAt: new Date('2026-01-01'),
    updatedAt: new Date('2026-01-01'),
  },
  trainerProfile: null,
  _count: { students: 0 },
};

describe('/api/admin/users', () => {
  beforeEach(() => vi.clearAllMocks());

  describe('permisos', () => {
    it('sin token → 401', async () => {
      const res = await request(app).get('/api/admin/users');
      expect(res.status).toBe(401);
    });

    it('con rol distinto de ADMIN → 403', async () => {
      const res = await request(app)
        .get('/api/admin/users')
        .set('Authorization', `Bearer ${trainerToken}`);
      expect(res.status).toBe(403);
      expect(userRepository.findMany).not.toHaveBeenCalled();
    });
  });

  it('GET / lista paginada sin datos sensibles', async () => {
    vi.mocked(userRepository.findMany).mockResolvedValue({ items: [member], total: 1 });

    const res = await request(app)
      .get('/api/admin/users?role=MEMBER&search=juan&page=1&pageSize=10')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ total: 1, page: 1, pageSize: 10 });
    expect(res.body.items[0]).toMatchObject({
      fullName: 'Juan Pérez',
      memberProfile: { onboardingCompleted: false, membershipStartDate: '2026-01-01' },
      trainerProfile: null,
    });
    expect(res.body.items[0]).not.toHaveProperty('passwordHash');
    expect(res.body.items[0].memberProfile).not.toHaveProperty('qrSecret');
  });

  it('POST / crea el usuario → 201', async () => {
    vi.mocked(userRepository.findByEmail).mockResolvedValue(null);
    vi.mocked(userRepository.create).mockResolvedValue(member);

    const res = await request(app)
      .post('/api/admin/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        email: 'juan@gym.com',
        password: 'secreta123',
        firstName: 'Juan',
        lastName: 'Pérez',
      });

    expect(res.status).toBe(201);
    expect(res.body.id).toBe(MEMBER_ID);
  });

  it('POST / email duplicado → 409', async () => {
    vi.mocked(userRepository.findByEmail).mockResolvedValue({ id: MEMBER_ID });

    const res = await request(app)
      .post('/api/admin/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        email: 'juan@gym.com',
        password: 'secreta123',
        firstName: 'Juan',
        lastName: 'Pérez',
      });

    expect(res.status).toBe(409);
  });

  it('POST / datos inválidos → 400 con el detalle', async () => {
    const res = await request(app)
      .post('/api/admin/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ email: 'mal' });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.details.length).toBeGreaterThan(1);
  });

  it('PATCH /:id/role sobre sí mismo → 403', async () => {
    const res = await request(app)
      .patch(`/api/admin/users/${ADMIN_ID}/role`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ role: 'MEMBER' });
    expect(res.status).toBe(403);
  });

  it('PATCH /:id/status desactiva al usuario', async () => {
    vi.mocked(userRepository.findById).mockResolvedValue(member);
    vi.mocked(userRepository.changeStatus).mockResolvedValue({ ...member, status: 'INACTIVE' });

    const res = await request(app)
      .patch(`/api/admin/users/${MEMBER_ID}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'INACTIVE' });

    expect(res.status).toBe(200);
    expect(res.body.status).toBe('INACTIVE');
  });

  it('DELETE /:id → 204', async () => {
    vi.mocked(userRepository.findById).mockResolvedValue(member);

    const res = await request(app)
      .delete(`/api/admin/users/${MEMBER_ID}`)
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(204);
    expect(userRepository.softDelete).toHaveBeenCalled();
  });

  it('GET /:id con id inválido → 400', async () => {
    const res = await request(app)
      .get('/api/admin/users/no-es-uuid')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(res.status).toBe(400);
  });
});
