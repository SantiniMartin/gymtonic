import crypto from 'node:crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { createApp } from '../../../../src/app.js';
import { signAccessToken } from '../../../../src/lib/jwt.js';
import { sendPasswordResetEmail } from '../../../../src/lib/mailer.js';
import { hashPassword, verifyPassword } from '../../../../src/lib/password.js';
import { passwordRepository } from '../../../../src/modules/password/password.repository.js';

// Todo lo externo va simulado: estos tests prueban HTTP, no la base, el SMTP ni argon2.
vi.mock('../../../../src/modules/password/password.repository.js', () => ({
  passwordRepository: {
    findActiveUserByEmail: vi.fn(),
    findActiveUserById: vi.fn(),
    createResetToken: vi.fn(),
    resetPassword: vi.fn(),
    changePassword: vi.fn(),
  },
}));
vi.mock('../../../../src/lib/mailer.js', () => ({ sendPasswordResetEmail: vi.fn() }));
vi.mock('../../../../src/lib/password.js', () => ({
  hashPassword: vi.fn(),
  verifyPassword: vi.fn(),
}));

const USER_ID = '3f1c2b8e-1d2a-4c3b-9e8f-0a1b2c3d4e5f';

const juan = {
  id: USER_ID,
  email: 'juan.perez@gymtonic.local',
  passwordHash: 'hash-actual',
  firstName: 'Juan',
  lastName: 'Pérez',
  status: 'ACTIVE',
  deletedAt: null,
};

function sha256(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function bearer(): string {
  return `Bearer ${signAccessToken({ id: USER_ID, role: 'MEMBER' })}`;
}

const app = createApp();

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(hashPassword).mockResolvedValue('hash-nuevo');
  vi.mocked(sendPasswordResetEmail).mockResolvedValue(undefined);
  vi.mocked(passwordRepository.createResetToken).mockResolvedValue(undefined);
  vi.mocked(passwordRepository.changePassword).mockResolvedValue(undefined);
});

describe('POST /api/auth/forgot-password', () => {
  it('con un email inválido responde 400', async () => {
    const res = await request(app).post('/api/auth/forgot-password').send({ email: 'no-es-email' });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(passwordRepository.findActiveUserByEmail).not.toHaveBeenCalled();
  });

  it('responde 202 con el mismo mensaje exista o no el email, y manda mail solo si existe', async () => {
    vi.mocked(passwordRepository.findActiveUserByEmail).mockResolvedValueOnce(null);
    const unknown = await request(app)
      .post('/api/auth/forgot-password')
      .send({ email: 'nadie@gymtonic.local' });

    vi.mocked(passwordRepository.findActiveUserByEmail).mockResolvedValueOnce(juan as never);
    const known = await request(app)
      .post('/api/auth/forgot-password')
      .send({ email: 'Juan.Perez@GymTonic.local' });

    expect(unknown.status).toBe(202);
    expect(known.status).toBe(202);
    expect(known.body).toEqual(unknown.body);

    await vi.waitFor(() => expect(sendPasswordResetEmail).toHaveBeenCalledOnce());
    expect(sendPasswordResetEmail).toHaveBeenCalledWith(
      expect.objectContaining({ to: 'juan.perez@gymtonic.local' }),
    );
    expect(passwordRepository.findActiveUserByEmail).toHaveBeenNthCalledWith(
      1,
      'nadie@gymtonic.local',
    );
    expect(passwordRepository.findActiveUserByEmail).toHaveBeenNthCalledWith(
      2,
      'juan.perez@gymtonic.local',
    );
  });
});

describe('POST /api/auth/reset-password', () => {
  const token = 'c'.repeat(64);
  const body = { token, newPassword: 'NuevaClave123' };

  it('con datos inválidos responde 400', async () => {
    const res = await request(app).post('/api/auth/reset-password').send({});

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(passwordRepository.resetPassword).not.toHaveBeenCalled();
  });

  it('con un token inválido, usado o vencido responde 400 con un mensaje genérico', async () => {
    vi.mocked(passwordRepository.resetPassword).mockResolvedValue(false);

    const res = await request(app).post('/api/auth/reset-password').send(body);

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('BAD_REQUEST');
  });

  it('con un token válido responde 204 sin pedir sesión, consume el token por su hash y limpia la cookie', async () => {
    vi.mocked(passwordRepository.resetPassword).mockResolvedValue(true);

    const res = await request(app).post('/api/auth/reset-password').send(body);

    expect(res.status).toBe(204);
    expect(passwordRepository.resetPassword).toHaveBeenCalledWith({
      tokenHash: sha256(token),
      passwordHash: 'hash-nuevo',
    });
    const cookies = String(res.headers['set-cookie'] ?? '');
    expect(cookies).toContain('gt_refresh=;');
    expect(cookies).toContain('Path=/api/auth');
  });
});

describe('PATCH /api/auth/password', () => {
  const body = { currentPassword: 'ClaveActual1', newPassword: 'ClaveNueva123' };

  it('sin token responde 401', async () => {
    const res = await request(app).patch('/api/auth/password').send(body);

    expect(res.status).toBe(401);
    expect(passwordRepository.changePassword).not.toHaveBeenCalled();
  });

  it('con datos inválidos responde 400', async () => {
    const res = await request(app)
      .patch('/api/auth/password')
      .set('Authorization', bearer())
      .send({});

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(passwordRepository.changePassword).not.toHaveBeenCalled();
  });

  it('con una contraseña nueva igual a la actual responde 400', async () => {
    const res = await request(app)
      .patch('/api/auth/password')
      .set('Authorization', bearer())
      .send({ currentPassword: 'ClaveActual1', newPassword: 'ClaveActual1' });

    expect(res.status).toBe(400);
    expect(passwordRepository.changePassword).not.toHaveBeenCalled();
  });

  it('con la contraseña actual incorrecta responde 400 y no cambia nada', async () => {
    vi.mocked(passwordRepository.findActiveUserById).mockResolvedValue(juan as never);
    vi.mocked(verifyPassword).mockResolvedValue(false);

    const res = await request(app)
      .patch('/api/auth/password')
      .set('Authorization', bearer())
      .send(body);

    expect(res.status).toBe(400);
    expect(passwordRepository.changePassword).not.toHaveBeenCalled();
  });

  it('si el usuario ya no está activo responde 401', async () => {
    vi.mocked(passwordRepository.findActiveUserById).mockResolvedValue(null);

    const res = await request(app)
      .patch('/api/auth/password')
      .set('Authorization', bearer())
      .send(body);

    expect(res.status).toBe(401);
    expect(passwordRepository.changePassword).not.toHaveBeenCalled();
  });

  it('cambia la contraseña: responde 204, guarda el hash nuevo y limpia la cookie', async () => {
    vi.mocked(passwordRepository.findActiveUserById).mockResolvedValue(juan as never);
    vi.mocked(verifyPassword).mockResolvedValue(true);

    const res = await request(app)
      .patch('/api/auth/password')
      .set('Authorization', bearer())
      .send(body);

    expect(res.status).toBe(204);
    expect(passwordRepository.changePassword).toHaveBeenCalledWith(USER_ID, 'hash-nuevo');
    const cookies = String(res.headers['set-cookie'] ?? '');
    expect(cookies).toContain('gt_refresh=;');
  });
});
