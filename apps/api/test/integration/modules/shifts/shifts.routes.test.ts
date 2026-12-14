import { beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import type { Role } from '@prisma/client';
import { createApp } from '../../../../src/app.js';
import { signAccessToken } from '../../../../src/lib/jwt.js';
import type { ShiftEntity } from '../../../../src/modules/shifts/shifts.dto.js';
import { shiftRepository } from '../../../../src/modules/shifts/shifts.repository.js';

// Reemplazamos el repository: estos tests prueban HTTP y las reglas del service, no la base.
vi.mock('../../../../src/modules/shifts/shifts.repository.js', () => ({
  shiftRepository: {
    openShift: vi.fn(),
    closeShift: vi.fn(),
    findShifts: vi.fn(),
    findById: vi.fn(),
    update: vi.fn(),
    createManual: vi.fn(),
  },
}));

const TRAINER_ID = '9a8b7c6d-1d2a-4c3b-9e8f-0a1b2c3d4e5f';
const ADMIN_ID = '1b2c3d4e-1d2a-4c3b-9e8f-0a1b2c3d4e5f';
const SHIFT_ID = '3f1c2b8e-1d2a-4c3b-9e8f-0a1b2c3d4e5f';

const openShift: ShiftEntity = {
  id: SHIFT_ID,
  trainerId: TRAINER_ID,
  checkIn: new Date('2026-12-04T10:00:00.000Z'),
  checkOut: null,
  durationMinutes: null,
};

const closedShift: ShiftEntity = {
  ...openShift,
  checkOut: new Date('2026-12-04T14:00:00.000Z'),
  durationMinutes: 240,
};

function bearer(role: Role = 'TRAINER', id: string = TRAINER_ID): string {
  return `Bearer ${signAccessToken({ id, role })}`;
}

const app = createApp();

beforeEach(() => vi.clearAllMocks());

describe('POST /api/trainer/shifts/check-in', () => {
  it('sin token responde 401', async () => {
    const res = await request(app).post('/api/trainer/shifts/check-in');

    expect(res.status).toBe(401);
    expect(shiftRepository.openShift).not.toHaveBeenCalled();
  });

  it.each(['MEMBER', 'ADMIN'] as const)('con rol %s responde 403', async (role) => {
    const res = await request(app)
      .post('/api/trainer/shifts/check-in')
      .set('Authorization', bearer(role));

    expect(res.status).toBe(403);
    expect(shiftRepository.openShift).not.toHaveBeenCalled();
  });

  it('abre un turno para el entrenador del token y responde 201', async () => {
    vi.mocked(shiftRepository.openShift).mockResolvedValue(openShift);

    const res = await request(app)
      .post('/api/trainer/shifts/check-in')
      .set('Authorization', bearer());

    expect(res.status).toBe(201);
    expect(res.body).toEqual({
      id: SHIFT_ID,
      trainerId: TRAINER_ID,
      checkIn: '2026-12-04T10:00:00.000Z',
      checkOut: null,
      durationMinutes: null,
      open: true,
    });
    expect(shiftRepository.openShift).toHaveBeenCalledWith(TRAINER_ID);
  });

  it('si ya hay un turno abierto responde 409', async () => {
    vi.mocked(shiftRepository.openShift).mockResolvedValue(null);

    const res = await request(app)
      .post('/api/trainer/shifts/check-in')
      .set('Authorization', bearer());

    expect(res.status).toBe(409);
  });
});

describe('POST /api/trainer/shifts/check-out', () => {
  it('sin token responde 401', async () => {
    const res = await request(app).post('/api/trainer/shifts/check-out');

    expect(res.status).toBe(401);
    expect(shiftRepository.closeShift).not.toHaveBeenCalled();
  });

  it.each(['MEMBER', 'ADMIN'] as const)('con rol %s responde 403', async (role) => {
    const res = await request(app)
      .post('/api/trainer/shifts/check-out')
      .set('Authorization', bearer(role));

    expect(res.status).toBe(403);
    expect(shiftRepository.closeShift).not.toHaveBeenCalled();
  });

  it('cierra el turno abierto y devuelve la duración calculada', async () => {
    vi.mocked(shiftRepository.closeShift).mockResolvedValue(closedShift);

    const res = await request(app)
      .post('/api/trainer/shifts/check-out')
      .set('Authorization', bearer());

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      id: SHIFT_ID,
      checkOut: '2026-12-04T14:00:00.000Z',
      durationMinutes: 240,
      open: false,
    });
    expect(shiftRepository.closeShift).toHaveBeenCalledWith(TRAINER_ID);
  });

  it('sin un turno abierto responde 409', async () => {
    vi.mocked(shiftRepository.closeShift).mockResolvedValue(null);

    const res = await request(app)
      .post('/api/trainer/shifts/check-out')
      .set('Authorization', bearer());

    expect(res.status).toBe(409);
  });
});

describe('GET /api/trainer/shifts', () => {
  it('sin token responde 401', async () => {
    const res = await request(app).get('/api/trainer/shifts');

    expect(res.status).toBe(401);
    expect(shiftRepository.findShifts).not.toHaveBeenCalled();
  });

  it.each(['MEMBER', 'ADMIN'] as const)('con rol %s responde 403', async (role) => {
    const res = await request(app).get('/api/trainer/shifts').set('Authorization', bearer(role));

    expect(res.status).toBe(403);
    expect(shiftRepository.findShifts).not.toHaveBeenCalled();
  });

  it('lista los turnos del entrenador del token', async () => {
    vi.mocked(shiftRepository.findShifts).mockResolvedValue([closedShift, openShift]);

    const res = await request(app).get('/api/trainer/shifts').set('Authorization', bearer());

    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(2);
    expect(res.body[0]).toMatchObject({ id: SHIFT_ID, durationMinutes: 240, open: false });
    expect(shiftRepository.findShifts).toHaveBeenCalledWith({
      trainerId: TRAINER_ID,
      from: undefined,
      to: undefined,
    });
  });

  it('con ?from= y ?to= toma el día completo en el rango', async () => {
    vi.mocked(shiftRepository.findShifts).mockResolvedValue([]);

    const res = await request(app)
      .get('/api/trainer/shifts?from=2026-12-01&to=2026-12-05')
      .set('Authorization', bearer());

    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
    expect(shiftRepository.findShifts).toHaveBeenCalledWith({
      trainerId: TRAINER_ID,
      from: new Date('2026-12-01T00:00:00.000Z'),
      to: new Date('2026-12-05T23:59:59.999Z'),
    });
  });

  it.each(['?from=ayer', '?to=2026-13-45', '?from=2026-12-05&to=2026-12-01'])(
    'con filtros inválidos (%s) responde 400',
    async (qs) => {
      const res = await request(app).get(`/api/trainer/shifts${qs}`).set('Authorization', bearer());

      expect(res.status).toBe(400);
      expect(shiftRepository.findShifts).not.toHaveBeenCalled();
    },
  );

  it('el entrenador sale del token: un trainerId en la query se ignora', async () => {
    vi.mocked(shiftRepository.findShifts).mockResolvedValue([]);

    await request(app)
      .get('/api/trainer/shifts?trainerId=00000000-0000-4000-8000-000000000000')
      .set('Authorization', bearer());

    expect(shiftRepository.findShifts).toHaveBeenCalledWith(
      expect.objectContaining({ trainerId: TRAINER_ID }),
    );
  });
});

describe('PUT /api/admin/shifts/:id', () => {
  const url = `/api/admin/shifts/${SHIFT_ID}`;

  it('sin token responde 401', async () => {
    const res = await request(app).put(url).send({ checkOut: '2026-12-04T14:00:00.000Z' });

    expect(res.status).toBe(401);
    expect(shiftRepository.update).not.toHaveBeenCalled();
  });

  it.each(['MEMBER', 'TRAINER'] as const)('con rol %s responde 403', async (role) => {
    const res = await request(app)
      .put(url)
      .set('Authorization', bearer(role))
      .send({ checkOut: '2026-12-04T14:00:00.000Z' });

    expect(res.status).toBe(403);
    expect(shiftRepository.update).not.toHaveBeenCalled();
  });

  it('con un id que no es UUID responde 400', async () => {
    const res = await request(app)
      .put('/api/admin/shifts/abc')
      .set('Authorization', bearer('ADMIN', ADMIN_ID))
      .send({ checkOut: '2026-12-04T14:00:00.000Z' });

    expect(res.status).toBe(400);
    expect(shiftRepository.findById).not.toHaveBeenCalled();
  });

  it.each([
    ['sin campos', {}],
    ['con fecha inválida', { checkOut: 'mañana' }],
    ['con fecha futura', { checkOut: '2999-01-01T00:00:00.000Z' }],
  ])('%s responde 400', async (_nombre, body) => {
    const res = await request(app)
      .put(url)
      .set('Authorization', bearer('ADMIN', ADMIN_ID))
      .send(body);

    expect(res.status).toBe(400);
    expect(shiftRepository.update).not.toHaveBeenCalled();
  });

  it('si el turno no existe responde 404', async () => {
    vi.mocked(shiftRepository.findById).mockResolvedValue(null);

    const res = await request(app)
      .put(url)
      .set('Authorization', bearer('ADMIN', ADMIN_ID))
      .send({ checkOut: '2026-12-04T14:00:00.000Z' });

    expect(res.status).toBe(404);
    expect(shiftRepository.update).not.toHaveBeenCalled();
  });

  it('un egreso anterior al ingreso responde 400', async () => {
    vi.mocked(shiftRepository.findById).mockResolvedValue(openShift);

    const res = await request(app)
      .put(url)
      .set('Authorization', bearer('ADMIN', ADMIN_ID))
      .send({ checkOut: '2026-12-04T09:00:00.000Z' });

    expect(res.status).toBe(400);
    expect(shiftRepository.update).not.toHaveBeenCalled();
  });

  it('cierra un turno olvidado, calcula la duración y lo audita con el admin como actor', async () => {
    vi.mocked(shiftRepository.findById).mockResolvedValue(openShift);
    vi.mocked(shiftRepository.update).mockResolvedValue(closedShift);

    const res = await request(app)
      .put(url)
      .set('Authorization', bearer('ADMIN', ADMIN_ID))
      .send({ checkOut: '2026-12-04T14:00:00.000Z' });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ durationMinutes: 240, open: false });
    expect(shiftRepository.update).toHaveBeenCalledWith(
      SHIFT_ID,
      {
        checkIn: new Date('2026-12-04T10:00:00.000Z'),
        checkOut: new Date('2026-12-04T14:00:00.000Z'),
        durationMinutes: 240,
      },
      {
        actorId: ADMIN_ID,
        action: 'SHIFT_CORRECTED',
        diff: {
          trainerId: TRAINER_ID,
          before: { checkOut: null, durationMinutes: null },
          after: { checkOut: '2026-12-04T14:00:00.000Z', durationMinutes: 240 },
        },
      },
    );
  });

  it('guarda en la auditoría el motivo de la corrección', async () => {
    vi.mocked(shiftRepository.findById).mockResolvedValue(openShift);
    vi.mocked(shiftRepository.update).mockResolvedValue(closedShift);

    await request(app)
      .put(url)
      .set('Authorization', bearer('ADMIN', ADMIN_ID))
      .send({ checkOut: '2026-12-04T14:00:00.000Z', note: '  Olvidó fichar la salida  ' });

    expect(vi.mocked(shiftRepository.update).mock.calls[0]![2].diff).toMatchObject({
      note: 'Olvidó fichar la salida',
    });
  });

  it('si el cambio no modifica nada, no escribe ni audita', async () => {
    vi.mocked(shiftRepository.findById).mockResolvedValue(closedShift);

    const res = await request(app)
      .put(url)
      .set('Authorization', bearer('ADMIN', ADMIN_ID))
      .send({ checkIn: '2026-12-04T10:00:00.000Z' });

    expect(res.status).toBe(200);
    expect(shiftRepository.update).not.toHaveBeenCalled();
  });
});

describe('GET /api/admin/shifts', () => {
  it.each(['MEMBER', 'TRAINER'] as const)('con rol %s responde 403', async (role) => {
    const res = await request(app)
      .get(`/api/admin/shifts?trainerId=${TRAINER_ID}`)
      .set('Authorization', bearer(role));

    expect(res.status).toBe(403);
    expect(shiftRepository.findShifts).not.toHaveBeenCalled();
  });

  it('sin un trainerId válido responde 400', async () => {
    const res = await request(app)
      .get('/api/admin/shifts')
      .set('Authorization', bearer('ADMIN', ADMIN_ID));

    expect(res.status).toBe(400);
    expect(shiftRepository.findShifts).not.toHaveBeenCalled();
  });

  it('devuelve los turnos del entrenador en el rango pedido', async () => {
    vi.mocked(shiftRepository.findShifts).mockResolvedValue([closedShift]);

    const res = await request(app)
      .get(`/api/admin/shifts?trainerId=${TRAINER_ID}&from=2026-12-01&to=2026-12-31`)
      .set('Authorization', bearer('ADMIN', ADMIN_ID));

    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
    expect(shiftRepository.findShifts).toHaveBeenCalledWith({
      trainerId: TRAINER_ID,
      from: new Date('2026-12-01T00:00:00.000Z'),
      to: new Date('2026-12-31T23:59:59.999Z'),
    });
  });
});

describe('POST /api/admin/shifts', () => {
  const body = {
    trainerId: TRAINER_ID,
    checkIn: '2026-12-04T10:00:00.000Z',
    checkOut: '2026-12-04T14:00:00.000Z',
    note: '  Olvidó fichar  ',
  };
  const post = (data: object, role: Role = 'ADMIN') =>
    request(app).post('/api/admin/shifts').set('Authorization', bearer(role, ADMIN_ID)).send(data);

  it.each(['MEMBER', 'TRAINER'] as const)('con rol %s responde 403', async (role) => {
    const res = await post(body, role);

    expect(res.status).toBe(403);
    expect(shiftRepository.createManual).not.toHaveBeenCalled();
  });

  it.each([
    ['sin entrenador', { trainerId: undefined }],
    ['sin ingreso', { checkIn: undefined }],
    ['sin egreso', { checkOut: undefined }],
    ['sin motivo', { note: '   ' }],
    ['con fecha futura', { checkOut: '2999-01-01T00:00:00.000Z' }],
    ['con egreso igual al ingreso', { checkOut: body.checkIn }],
    ['de más de 24 horas', { checkIn: '2026-12-01T10:00:00.000Z' }],
  ])('%s responde 400', async (_nombre, change) => {
    const res = await post({ ...body, ...change });

    expect(res.status).toBe(400);
    expect(shiftRepository.createManual).not.toHaveBeenCalled();
  });

  it('agrega el turno, calcula la duración y lo audita con el admin como actor', async () => {
    vi.mocked(shiftRepository.createManual).mockResolvedValue(closedShift);

    const res = await post(body);

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ id: SHIFT_ID, durationMinutes: 240, open: false });
    expect(shiftRepository.createManual).toHaveBeenCalledWith(
      {
        trainerId: TRAINER_ID,
        checkIn: new Date(body.checkIn),
        checkOut: new Date(body.checkOut),
        durationMinutes: 240,
      },
      {
        actorId: ADMIN_ID,
        action: 'SHIFT_CREATED',
        diff: {
          trainerId: TRAINER_ID,
          after: { checkIn: body.checkIn, checkOut: body.checkOut, durationMinutes: 240 },
          note: 'Olvidó fichar',
        },
      },
    );
  });

  it.each([
    ['TRAINER_NOT_FOUND', 404],
    ['PERIOD_PAID', 409],
    ['OVERLAP', 409],
  ] as const)('si el repository informa %s responde %i', async (failure, status) => {
    vi.mocked(shiftRepository.createManual).mockResolvedValue(failure);

    const res = await post(body);

    expect(res.status).toBe(status);
  });
});
