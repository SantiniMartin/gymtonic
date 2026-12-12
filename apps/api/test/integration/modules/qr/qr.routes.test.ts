import { beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import type { Role } from '@prisma/client';
import { createApp } from '../../../../src/app.js';
import { signAccessToken } from '../../../../src/lib/jwt.js';
import { qrRepository } from '../../../../src/modules/qr/qr.repository.js';

// Reemplazamos el repository: estos tests prueban HTTP, no la base.
vi.mock('../../../../src/modules/qr/qr.repository.js', () => ({
  qrRepository: {
    findSecret: vi.fn(),
    rotateSecret: vi.fn(),
  },
}));

const MEMBER_ID = '9a8b7c6d-1d2a-4c3b-9e8f-0a1b2c3d4e5f';
const ADMIN_ID = '1a2b3c4d-1d2a-4c3b-9e8f-0a1b2c3d4e5f';
const QR_SECRET = 'secreto-de-prueba-del-alumno';

function bearer(role: Role, id: string): string {
  return `Bearer ${signAccessToken({ id, role })}`;
}

const app = createApp();

beforeEach(() => vi.clearAllMocks());

describe('GET /api/me/qr', () => {
  it('sin token responde 401', async () => {
    const res = await request(app).get('/api/me/qr');

    expect(res.status).toBe(401);
    expect(qrRepository.findSecret).not.toHaveBeenCalled();
  });

  it.each(['ADMIN', 'TRAINER'] as const)('con rol %s responde 403', async (role) => {
    const res = await request(app).get('/api/me/qr').set('Authorization', bearer(role, ADMIN_ID));

    expect(res.status).toBe(403);
    expect(qrRepository.findSecret).not.toHaveBeenCalled();
  });

  it('si el alumno no tiene perfil responde 404', async () => {
    vi.mocked(qrRepository.findSecret).mockResolvedValue(null);

    const res = await request(app)
      .get('/api/me/qr')
      .set('Authorization', bearer('MEMBER', MEMBER_ID));

    expect(res.status).toBe(404);
  });

  it('devuelve un token firmado con el secreto del alumno y de corta duración', async () => {
    vi.mocked(qrRepository.findSecret).mockResolvedValue({ qrSecret: QR_SECRET });

    const res = await request(app)
      .get('/api/me/qr')
      .set('Authorization', bearer('MEMBER', MEMBER_ID));

    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('private, no-store');
    expect(res.body.expiresInSeconds).toBe(60);
    expect(qrRepository.findSecret).toHaveBeenCalledWith(MEMBER_ID);

    // El token se verifica con el secreto del alumno (no con el secreto global de la API).
    const decoded = jwt.verify(res.body.token, QR_SECRET) as jwt.JwtPayload;
    expect(decoded.sub).toBe(MEMBER_ID);
    expect(decoded.type).toBe('qr');
    expect(decoded.exp! - decoded.iat!).toBe(60);
    expect(() => jwt.verify(res.body.token, 'otro-secreto')).toThrow();
  });
});

describe('POST /api/admin/members/:id/qr/rotate', () => {
  const url = `/api/admin/members/${MEMBER_ID}/qr/rotate`;

  it('sin token responde 401', async () => {
    const res = await request(app).post(url);

    expect(res.status).toBe(401);
    expect(qrRepository.rotateSecret).not.toHaveBeenCalled();
  });

  it.each(['MEMBER', 'TRAINER'] as const)('con rol %s responde 403', async (role) => {
    const res = await request(app).post(url).set('Authorization', bearer(role, MEMBER_ID));

    expect(res.status).toBe(403);
    expect(qrRepository.rotateSecret).not.toHaveBeenCalled();
  });

  it('con un id inválido responde 400', async () => {
    const res = await request(app)
      .post('/api/admin/members/no-es-uuid/qr/rotate')
      .set('Authorization', bearer('ADMIN', ADMIN_ID));

    expect(res.status).toBe(400);
    expect(qrRepository.rotateSecret).not.toHaveBeenCalled();
  });

  it('si el alumno no existe responde 404', async () => {
    vi.mocked(qrRepository.findSecret).mockResolvedValue(null);

    const res = await request(app).post(url).set('Authorization', bearer('ADMIN', ADMIN_ID));

    expect(res.status).toBe(404);
    expect(qrRepository.rotateSecret).not.toHaveBeenCalled();
  });

  it('rota el secreto con un valor nuevo y responde 204', async () => {
    vi.mocked(qrRepository.findSecret).mockResolvedValue({ qrSecret: QR_SECRET });
    vi.mocked(qrRepository.rotateSecret).mockResolvedValue(undefined);

    const res = await request(app).post(url).set('Authorization', bearer('ADMIN', ADMIN_ID));

    expect(res.status).toBe(204);
    expect(qrRepository.rotateSecret).toHaveBeenCalledTimes(1);

    const [memberId, newSecret, actorId] = vi.mocked(qrRepository.rotateSecret).mock.calls[0]!;
    expect(memberId).toBe(MEMBER_ID);
    // El admin queda como autor en la auditoría.
    expect(actorId).toBe(ADMIN_ID);
    expect(newSecret).toMatch(/^[0-9a-f]{64}$/);
    expect(newSecret).not.toBe(QR_SECRET);
  });
});
