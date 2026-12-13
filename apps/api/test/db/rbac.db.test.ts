import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { prisma } from '../../src/db/prisma.js';
import { createAuthenticatedMember, createTokensByRole } from './helpers/auth.js';
import { disconnectDatabase, resetDatabase } from './helpers/db.js';

const app = createApp();

describe('RBAC y onboarding contra PostgreSQL', () => {
  beforeEach(async () => {
    await resetDatabase();
  });

  afterAll(async () => {
    await disconnectDatabase();
  });

  it('rechaza con 401 si falta el token o es inválido', async () => {
    const endpoints = [
      { method: 'get' as const, path: '/api/me/qr' },
      { method: 'get' as const, path: '/api/trainer/salary' },
      { method: 'get' as const, path: '/api/admin/payroll' },
      { method: 'post' as const, path: '/api/access/scan' },
      { method: 'get' as const, path: '/api/notifications' },
    ];

    for (const ep of endpoints) {
      const noAuth = await request(app)[ep.method](ep.path);
      expect(noAuth.status).toBe(401);

      const badAuth = await request(app)
        [ep.method](ep.path)
        .set('Authorization', 'Bearer token-invalido');
      expect(badAuth.status).toBe(401);
    }
  });

  it('aplica separación estricta entre roles ADMIN, TRAINER y MEMBER', async () => {
    const { admin, trainer, member } = await createTokensByRole();

    // Rutas exclusivas de ADMIN
    for (const actor of [member, trainer]) {
      const scan = await request(app)
        .post('/api/access/scan')
        .set('Authorization', actor.authHeader)
        .send({ token: 'x' });
      expect(scan.status).toBe(403);

      const payroll = await request(app)
        .get('/api/admin/payroll')
        .set('Authorization', actor.authHeader);
      expect(payroll.status).toBe(403);

      const rotate = await request(app)
        .post(`/api/admin/members/${member.user.id}/qr/rotate`)
        .set('Authorization', actor.authHeader);
      expect(rotate.status).toBe(403);
    }

    const adminLogs = await request(app)
      .get('/api/admin/access-logs')
      .set('Authorization', admin.authHeader);
    expect(adminLogs.status).toBe(200);

    // Rutas exclusivas de TRAINER
    for (const actor of [member, admin]) {
      const salary = await request(app)
        .get('/api/trainer/salary')
        .set('Authorization', actor.authHeader);
      expect(salary.status).toBe(403);

      const shifts = await request(app)
        .get('/api/trainer/shifts')
        .set('Authorization', actor.authHeader);
      expect(shifts.status).toBe(403);
    }

    const trainerSalary = await request(app)
      .get('/api/trainer/salary')
      .set('Authorization', trainer.authHeader);
    expect(trainerSalary.status).toBe(200);

    // Rutas exclusivas de MEMBER
    for (const actor of [trainer, admin]) {
      const qr = await request(app).get('/api/me/qr').set('Authorization', actor.authHeader);
      expect(qr.status).toBe(403);

      const schedules = await request(app)
        .get('/api/me/schedules')
        .set('Authorization', actor.authHeader);
      expect(schedules.status).toBe(403);
    }

    const memberQr = await request(app).get('/api/me/qr').set('Authorization', member.authHeader);
    expect(memberQr.status).toBe(200);
  });

  it('requireOnboarding bloquea al MEMBER hasta completar onboarding en DB y no bloquea a ADMIN/TRAINER', async () => {
    const { admin, trainer } = await createTokensByRole();
    const pendingMember = await createAuthenticatedMember({ onboardingCompleted: false });

    const blocked = await request(app)
      .get('/api/me/schedules')
      .set('Authorization', pendingMember.authHeader);
    expect(blocked.status).toBe(403);
    expect(blocked.body.error.code).toBe('ONBOARDING_REQUIRED');

    await prisma.memberProfile.update({
      where: { userId: pendingMember.user.id },
      data: { onboardingCompleted: true },
    });

    const allowed = await request(app)
      .get('/api/me/schedules')
      .set('Authorization', pendingMember.authHeader);
    expect(allowed.status).toBe(200);

    // ADMIN y TRAINER no quedan bloqueados por requireOnboarding en rutas compartidas
    for (const actor of [admin, trainer]) {
      const exercises = await request(app)
        .get('/api/exercises')
        .set('Authorization', actor.authHeader);
      expect(exercises.status).toBe(200);
    }
  });
});
