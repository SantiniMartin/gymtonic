import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { prisma } from '../../src/db/prisma.js';
import { createAuthenticatedAdmin } from './helpers/auth.js';
import { disconnectDatabase, resetDatabase } from './helpers/db.js';
import { createTrainer } from './helpers/factories.js';

const app = createApp();

describe('Disponibilidad del entrenador contra PostgreSQL', () => {
  beforeEach(async () => {
    await resetDatabase();
  });

  afterAll(async () => {
    await disconnectDatabase();
  });

  it('reemplaza las franjas, y no las toca si el pedido no las trae', async () => {
    const admin = await createAuthenticatedAdmin();
    const { user } = await createTrainer();
    const put = (trainerProfile: object) =>
      request(app).put(`/api/admin/users/${user.id}`).set('Authorization', admin.authHeader).send({
        email: user.email,
        firstName: user.firstName,
        lastName: user.lastName,
        trainerProfile,
      });
    const monday = { dayOfWeek: 1, startTime: '16:00', endTime: '21:00' };
    const friday = { dayOfWeek: 5, startTime: '09:00', endTime: '13:00' };

    await put({ availability: [monday] });
    const replaced = await put({ availability: [friday] });
    const untouched = await put({ specialty: 'Fuerza' });

    expect(replaced.body.trainerProfile.availability).toEqual([friday]);
    expect(untouched.body.trainerProfile.availability).toEqual([friday]);
    expect(await prisma.trainerSchedule.count({ where: { trainerId: user.id } })).toBe(1);
    expect(await prisma.auditLog.count({ where: { action: 'USER_UPDATED' } })).toBe(3);
  });
});
