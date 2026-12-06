import { beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import type { Role } from '@prisma/client';
import { createApp } from '../../../../src/app.js';
import { signAccessToken } from '../../../../src/lib/jwt.js';
import type { PayrollEntity } from '../../../../src/modules/payroll/payroll.dto.js';
import { currentPeriod } from '../../../../src/modules/payroll/payroll.dto.js';
import { payrollRepository } from '../../../../src/modules/payroll/payroll.repository.js';

// Reemplazamos el repository: estos tests prueban HTTP y el armado de la respuesta, no la base.
vi.mock('../../../../src/modules/payroll/payroll.repository.js', () => ({
  payrollRepository: {
    findRates: vi.fn(),
    sumWorkedMinutes: vi.fn(),
    countActiveStudents: vi.fn(),
    findPayrolls: vi.fn(),
  },
}));

const TRAINER_ID = '9a8b7c6d-1d2a-4c3b-9e8f-0a1b2c3d4e5f';

const dec = (n: number) => ({ toNumber: () => n });

// Tarifas de Laura en el seed.
const rates = { hourlyRate: dec(8000), perStudentRate: dec(3000) };

function bearer(role: Role = 'TRAINER'): string {
  return `Bearer ${signAccessToken({ id: TRAINER_ID, role })}`;
}

const app = createApp();

beforeEach(() => vi.clearAllMocks());

describe('GET /api/trainer/salary', () => {
  it('sin token responde 401', async () => {
    const res = await request(app).get('/api/trainer/salary');

    expect(res.status).toBe(401);
    expect(payrollRepository.findRates).not.toHaveBeenCalled();
  });

  it.each(['MEMBER', 'ADMIN'] as const)('con rol %s responde 403', async (role) => {
    const res = await request(app).get('/api/trainer/salary').set('Authorization', bearer(role));

    expect(res.status).toBe(403);
    expect(payrollRepository.findRates).not.toHaveBeenCalled();
  });

  it('calcula el salario del mes en curso con los datos del seed de Laura (40 h y 2 alumnos)', async () => {
    vi.mocked(payrollRepository.findRates).mockResolvedValue(rates);
    vi.mocked(payrollRepository.sumWorkedMinutes).mockResolvedValue(2400);
    vi.mocked(payrollRepository.countActiveStudents).mockResolvedValue(2);

    const res = await request(app).get('/api/trainer/salary').set('Authorization', bearer());

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      period: currentPeriod(),
      hoursWorked: 40,
      hourlyRate: 8000,
      hoursAmount: 320000,
      studentsCount: 2,
      perStudentRate: 3000,
      studentsAmount: 6000,
      total: 326000,
    });
    expect(payrollRepository.sumWorkedMinutes).toHaveBeenCalledWith(TRAINER_ID, currentPeriod());
  });

  it('con ?period= calcula ese mes', async () => {
    vi.mocked(payrollRepository.findRates).mockResolvedValue(rates);
    vi.mocked(payrollRepository.sumWorkedMinutes).mockResolvedValue(0);
    vi.mocked(payrollRepository.countActiveStudents).mockResolvedValue(0);

    const res = await request(app)
      .get('/api/trainer/salary?period=2026-01')
      .set('Authorization', bearer());

    expect(res.status).toBe(200);
    expect(res.body.period).toBe('2026-01');
    expect(res.body.total).toBe(0);
    expect(payrollRepository.countActiveStudents).toHaveBeenCalledWith(TRAINER_ID, '2026-01');
  });

  it.each(['2026-13', '2026-1', 'noviembre', '2026-00'])(
    'con period inválido (%s) responde 400',
    async (period) => {
      const res = await request(app)
        .get(`/api/trainer/salary?period=${period}`)
        .set('Authorization', bearer());

      expect(res.status).toBe(400);
      expect(payrollRepository.findRates).not.toHaveBeenCalled();
    },
  );

  it('con un mes futuro responde 400', async () => {
    const res = await request(app)
      .get('/api/trainer/salary?period=2999-01')
      .set('Authorization', bearer());

    expect(res.status).toBe(400);
    expect(payrollRepository.findRates).not.toHaveBeenCalled();
  });

  it('si el usuario no tiene perfil de entrenador responde 404', async () => {
    vi.mocked(payrollRepository.findRates).mockResolvedValue(null);

    const res = await request(app).get('/api/trainer/salary').set('Authorization', bearer());

    expect(res.status).toBe(404);
  });

  it('el entrenador sale del token: un trainerId en la query se ignora', async () => {
    vi.mocked(payrollRepository.findRates).mockResolvedValue(rates);
    vi.mocked(payrollRepository.sumWorkedMinutes).mockResolvedValue(0);
    vi.mocked(payrollRepository.countActiveStudents).mockResolvedValue(0);

    await request(app)
      .get('/api/trainer/salary?trainerId=00000000-0000-4000-8000-000000000000')
      .set('Authorization', bearer());

    expect(payrollRepository.findRates).toHaveBeenCalledWith(TRAINER_ID);
  });
});

describe('GET /api/trainer/payrolls', () => {
  const payroll: PayrollEntity = {
    id: 'pr-1',
    period: '2026-10',
    hoursWorked: dec(40),
    studentsCount: 2,
    hoursAmount: dec(320000),
    studentsAmount: dec(6000),
    total: dec(326000),
    status: 'PAID',
    paidAt: new Date('2026-11-05T12:00:00.000Z'),
  };

  it('sin token responde 401', async () => {
    const res = await request(app).get('/api/trainer/payrolls');

    expect(res.status).toBe(401);
    expect(payrollRepository.findPayrolls).not.toHaveBeenCalled();
  });

  it.each(['MEMBER', 'ADMIN'] as const)('con rol %s responde 403', async (role) => {
    const res = await request(app).get('/api/trainer/payrolls').set('Authorization', bearer(role));

    expect(res.status).toBe(403);
    expect(payrollRepository.findPayrolls).not.toHaveBeenCalled();
  });

  it('devuelve el histórico del entrenador del token', async () => {
    vi.mocked(payrollRepository.findPayrolls).mockResolvedValue([payroll]);

    const res = await request(app).get('/api/trainer/payrolls').set('Authorization', bearer());

    expect(res.status).toBe(200);
    expect(res.body).toEqual([
      {
        id: 'pr-1',
        period: '2026-10',
        hoursWorked: 40,
        studentsCount: 2,
        hoursAmount: 320000,
        studentsAmount: 6000,
        total: 326000,
        status: 'PAID',
        paidAt: '2026-11-05T12:00:00.000Z',
      },
    ]);
    expect(payrollRepository.findPayrolls).toHaveBeenCalledWith(TRAINER_ID);
  });

  it('sin nóminas devuelve una lista vacía', async () => {
    vi.mocked(payrollRepository.findPayrolls).mockResolvedValue([]);

    const res = await request(app).get('/api/trainer/payrolls').set('Authorization', bearer());

    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
  });
});
