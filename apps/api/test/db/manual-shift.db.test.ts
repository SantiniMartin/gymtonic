import { PayrollStatus } from '@prisma/client';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { prisma } from '../../src/db/prisma.js';
import { createAuthenticatedAdmin } from './helpers/auth.js';
import { disconnectDatabase, resetDatabase } from './helpers/db.js';
import { createPayroll, createShift, createTrainer } from './helpers/factories.js';

const app = createApp();

describe('Alta manual de turnos contra PostgreSQL', () => {
  beforeEach(async () => {
    await resetDatabase();
  });

  afterAll(async () => {
    await disconnectDatabase();
  });

  async function setup() {
    const admin = await createAuthenticatedAdmin();
    const trainer = await createTrainer();
    const add = (checkIn: string, checkOut: string) =>
      request(app)
        .post('/api/admin/shifts')
        .set('Authorization', admin.authHeader)
        .send({ trainerId: trainer.user.id, checkIn, checkOut, note: 'Olvidó fichar' });
    return { trainer, add };
  }

  it('guarda el turno con su duración y su registro de auditoría', async () => {
    const { trainer, add } = await setup();

    const res = await add('2026-03-10T16:00:00.000Z', '2026-03-10T21:00:00.000Z');

    expect(res.status).toBe(201);
    const shifts = await prisma.trainerShift.findMany({ where: { trainerId: trainer.user.id } });
    expect(shifts).toMatchObject([{ id: res.body.id, durationMinutes: 300 }]);
    const audit = await prisma.auditLog.findMany({ where: { action: 'SHIFT_CREATED' } });
    expect(audit).toMatchObject([{ entity: 'TrainerShift', entityId: res.body.id }]);
  });

  it('rechaza las superposiciones, incluso con un turno abierto, y acepta turnos contiguos', async () => {
    const { trainer, add } = await setup();
    await createShift(trainer.user.id, {
      checkIn: new Date('2026-03-10T10:00:00.000Z'),
      checkOut: new Date('2026-03-10T12:00:00.000Z'),
    });
    await createShift(trainer.user.id, {
      checkIn: new Date('2026-03-12T10:00:00.000Z'),
      checkOut: null,
    });

    const partial = await add('2026-03-10T11:00:00.000Z', '2026-03-10T13:00:00.000Z');
    const open = await add('2026-03-12T11:00:00.000Z', '2026-03-12T13:00:00.000Z');
    const adjacent = await add('2026-03-10T12:00:00.000Z', '2026-03-10T14:00:00.000Z');

    expect(partial.status).toBe(409);
    expect(open.status).toBe(409);
    expect(adjacent.status).toBe(201);
  });

  it('no agrega turnos en un mes ya pagado', async () => {
    const { trainer, add } = await setup();
    await createPayroll(trainer.user.id, { period: '2026-03', status: PayrollStatus.PAID });

    const res = await add('2026-03-10T16:00:00.000Z', '2026-03-10T21:00:00.000Z');

    expect(res.status).toBe(409);
    expect(await prisma.trainerShift.count()).toBe(0);
  });
});
