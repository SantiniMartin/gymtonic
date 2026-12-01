import { beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { createApp } from '../../../../src/app.js';
import { passwordRepository } from '../../../../src/modules/password/password.repository.js';

// Todo lo externo va simulado: estos tests prueban HTTP, no la base ni el SMTP.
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

const app = createApp();

describe('rate limit de POST /api/auth/forgot-password', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(passwordRepository.findActiveUserByEmail).mockResolvedValue(null);
  });

  it('permite 5 pedidos por IP y el sexto responde 429 sin procesarlo', async () => {
    for (let i = 0; i < 5; i++) {
      const res = await request(app)
        .post('/api/auth/forgot-password')
        .send({ email: 'juan.perez@gymtonic.local' });
      expect(res.status).toBe(202);
    }

    const blocked = await request(app)
      .post('/api/auth/forgot-password')
      .send({ email: 'juan.perez@gymtonic.local' });

    expect(blocked.status).toBe(429);
    expect(blocked.body.error).toBeDefined();
    expect(passwordRepository.findActiveUserByEmail).toHaveBeenCalledTimes(5);
  });

  it('el límite no afecta a reset-password', async () => {
    const res = await request(app).post('/api/auth/reset-password').send({});

    expect(res.status).toBe(400);
  });
});
