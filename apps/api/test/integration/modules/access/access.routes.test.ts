import { AccessResult, InvoiceStatus, UserStatus, type Role } from '@prisma/client';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../../../src/app.js';
import { HttpError } from '../../../../src/lib/http-error.js';
import { signAccessToken } from '../../../../src/lib/jwt.js';
import { accessRepository } from '../../../../src/modules/access/access.repository.js';
import { qrService } from '../../../../src/modules/qr/qr.service.js';

vi.mock('../../../../src/modules/qr/qr.service.js', () => ({
  qrService: {
    verify: vi.fn(),
  },
}));

vi.mock('../../../../src/modules/access/access.repository.js', () => ({
  accessRepository: {
    findMemberWithUnpaidInvoices: vi.fn(),
    findRecentLog: vi.fn(),
    createLog: vi.fn(),
    findLogsPaged: vi.fn(),
  },
}));

const ADMIN_ID = '11111111-1111-4111-8111-111111111111';
const MEMBER_ID = '22222222-2222-4222-8222-222222222222';

function bearer(role: Role = 'ADMIN', id = ADMIN_ID): string {
  return `Bearer ${signAccessToken({ id, role })}`;
}

const app = createApp();

beforeEach(() => {
  vi.clearAllMocks();
});

describe('POST /api/access/scan', () => {
  it('sin token responde 401', async () => {
    const res = await request(app).post('/api/access/scan').send({ token: 'abc' });
    expect(res.status).toBe(401);
  });

  it.each(['MEMBER', 'TRAINER'] as const)('con rol %s responde 403', async (role) => {
    const res = await request(app)
      .post('/api/access/scan')
      .set('Authorization', bearer(role))
      .send({ token: 'abc' });
    expect(res.status).toBe(403);
  });

  it('sin token en body responde 400', async () => {
    const res = await request(app)
      .post('/api/access/scan')
      .set('Authorization', bearer())
      .send({});
    expect(res.status).toBe(400);
  });

  it('con QR vencido o inválido responde 401', async () => {
    vi.mocked(qrService.verify).mockRejectedValue(HttpError.unauthorized('QR inválido o vencido'));

    const res = await request(app)
      .post('/api/access/scan')
      .set('Authorization', bearer())
      .send({ token: 'expired' });
    expect(res.status).toBe(401);
  });

  it('escanea QR válido de alumno con 1 cuota impaga y responde 200 WARNED', async () => {
    vi.mocked(qrService.verify).mockResolvedValue(MEMBER_ID);
    vi.mocked(accessRepository.findMemberWithUnpaidInvoices).mockResolvedValue({
      userId: MEMBER_ID,
      user: {
        id: MEMBER_ID,
        firstName: 'Martin',
        lastName: 'Diaz',
        email: 'martin.diaz@gymtonic.local',
        status: UserStatus.ACTIVE,
      },
      invoices: [
        { id: 'i1', status: InvoiceStatus.OVERDUE, dueDate: new Date('2026-11-10T00:00:00.000Z') },
      ],
    } as never);
    vi.mocked(accessRepository.findRecentLog).mockResolvedValue(null);
    vi.mocked(accessRepository.createLog).mockResolvedValue({
      id: 'log-1',
      memberId: MEMBER_ID,
      result: AccessResult.WARNED,
      reason: 'Adeuda 1 cuota',
      unpaidInvoices: 1,
      scannedAt: new Date('2026-12-07T10:00:00.000Z'),
    });

    const res = await request(app)
      .post('/api/access/scan')
      .set('Authorization', bearer())
      .send({ token: 'valid-qr' });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      id: 'log-1',
      result: AccessResult.WARNED,
      warning: 'Adeuda 1 cuota',
      unpaidInvoices: 1,
      duplicate: false,
      member: { id: MEMBER_ID, email: 'martin.diaz@gymtonic.local' },
    });
  });
});

describe('GET /api/admin/access-logs', () => {
  it('sin token responde 401 y con rol no ADMIN responde 403', async () => {
    const r401 = await request(app).get('/api/admin/access-logs');
    expect(r401.status).toBe(401);

    const r403 = await request(app)
      .get('/api/admin/access-logs')
      .set('Authorization', bearer('MEMBER'));
    expect(r403.status).toBe(403);
  });

  it('con filtro inválido responde 400', async () => {
    const res = await request(app)
      .get('/api/admin/access-logs?result=INVALIDO')
      .set('Authorization', bearer());
    expect(res.status).toBe(400);
  });

  it('devuelve los logs filtrados y paginados', async () => {
    vi.mocked(accessRepository.findLogsPaged).mockResolvedValue({
      items: [
        {
          id: 'log-1',
          memberId: MEMBER_ID,
          result: AccessResult.DENIED,
          reason: 'Adeuda 2 o más cuotas — acercate a mesa de entrada',
          unpaidInvoices: 2,
          scannedAt: new Date('2026-12-07T10:00:00.000Z'),
          member: {
            user: {
              id: MEMBER_ID,
              firstName: 'Carla',
              lastName: 'Fernandez',
              email: 'carla.fernandez@gymtonic.local',
            },
          },
        } as never,
      ],
      total: 1,
    });

    const res = await request(app)
      .get('/api/admin/access-logs?from=2026-12-01&to=2026-12-07&result=DENIED')
      .set('Authorization', bearer());

    expect(res.status).toBe(200);
    expect(res.body.total).toBe(1);
    expect(res.body.items[0]).toMatchObject({
      id: 'log-1',
      result: AccessResult.DENIED,
      unpaidInvoices: 2,
      member: { email: 'carla.fernandez@gymtonic.local' },
    });
  });
});
