import type { AuditLog } from '@prisma/client';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { signAccessToken } from '../../../../src/lib/jwt.js';
import { auditRepository } from '../../../../src/modules/audit/audit.repository.js';

// Reemplazamos el repository: el test recorre app → auth → rol → controller → DTO → service
// sin tocar la base de datos.
vi.mock('../../../../src/modules/audit/audit.repository.js', () => ({
  auditRepository: { create: vi.fn(), findPaged: vi.fn() },
}));

import { createApp } from '../../../../src/app.js';

const URL = '/api/admin/audit-logs';

const entry: AuditLog = {
  id: '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d',
  actorId: '11111111-1111-4111-8111-111111111111',
  action: 'USER_ROLE_CHANGED',
  entity: 'User',
  entityId: 'abc',
  diff: { before: { role: 'MEMBER' }, after: { role: 'TRAINER' } },
  createdAt: new Date('2026-11-30T12:00:00.000Z'),
};

const adminToken = signAccessToken({ id: '11111111-1111-4111-8111-111111111111', role: 'ADMIN' });
const trainerToken = signAccessToken({
  id: '22222222-2222-4222-8222-222222222222',
  role: 'TRAINER',
});
const memberToken = signAccessToken({ id: '33333333-3333-4333-8333-333333333333', role: 'MEMBER' });

describe('GET /api/admin/audit-logs (integración con supertest)', () => {
  const app = createApp();

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(auditRepository.findPaged).mockResolvedValue({ items: [entry], total: 1 });
  });

  it('devuelve 401 sin token y no consulta la base', async () => {
    const res = await request(app).get(URL);

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
    expect(auditRepository.findPaged).not.toHaveBeenCalled();
  });

  it('devuelve 401 con un token inválido', async () => {
    const res = await request(app).get(URL).set('Authorization', 'Bearer token.invalido.123');

    expect(res.status).toBe(401);
    expect(auditRepository.findPaged).not.toHaveBeenCalled();
  });

  it('devuelve 403 si el usuario es un alumno', async () => {
    const res = await request(app).get(URL).set('Authorization', `Bearer ${memberToken}`);

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
    expect(auditRepository.findPaged).not.toHaveBeenCalled();
  });

  it('devuelve 403 si el usuario es un entrenador', async () => {
    const res = await request(app).get(URL).set('Authorization', `Bearer ${trainerToken}`);

    expect(res.status).toBe(403);
    expect(auditRepository.findPaged).not.toHaveBeenCalled();
  });

  it('devuelve 200 con el listado paginado para un administrador', async () => {
    const res = await request(app).get(URL).set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      items: [
        {
          id: entry.id,
          actorId: entry.actorId,
          action: 'USER_ROLE_CHANGED',
          entity: 'User',
          entityId: 'abc',
          diff: { before: { role: 'MEMBER' }, after: { role: 'TRAINER' } },
          createdAt: '2026-11-30T12:00:00.000Z',
        },
      ],
      total: 1,
      page: 1,
      pageSize: 20,
    });
  });

  it('pasa los filtros y la paginación al repository', async () => {
    const res = await request(app)
      .get(URL)
      .query({
        entity: 'User',
        actorId: entry.actorId!,
        from: '2026-11-01',
        to: '2026-11-30',
        page: '2',
        pageSize: '10',
      })
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    expect(res.body.page).toBe(2);
    expect(res.body.pageSize).toBe(10);
    expect(auditRepository.findPaged).toHaveBeenCalledWith({
      filters: {
        entity: 'User',
        actorId: entry.actorId,
        from: new Date('2026-11-01T00:00:00.000Z'),
        to: new Date('2026-11-30T23:59:59.999Z'),
      },
      skip: 10,
      take: 10,
    });
  });

  it('devuelve 400 si los filtros son inválidos', async () => {
    const res = await request(app)
      .get(URL)
      .query({ actorId: 'hola' })
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(auditRepository.findPaged).not.toHaveBeenCalled();
  });
});
