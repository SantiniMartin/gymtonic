import { PaymentMethod, Prisma, type Role } from '@prisma/client';
import ExcelJS from 'exceljs';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../../../src/app.js';
import { signAccessToken } from '../../../../src/lib/jwt.js';
import { dashboardService } from '../../../../src/modules/dashboard/dashboard.service.js';
import { reportRepository } from '../../../../src/modules/reports/reports.repository.js';

vi.mock('../../../../src/modules/reports/reports.repository.js', () => ({
  reportRepository: {
    findApprovedPaymentsBatch: vi.fn(),
    findMembersWithBilling: vi.fn(),
    findPayrollsBatch: vi.fn(),
    findAccessLogsBatch: vi.fn(),
  },
}));

vi.mock('../../../../src/modules/dashboard/dashboard.service.js', () => ({
  dashboardService: {
    getDashboard: vi.fn(),
  },
}));

const ADMIN_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

function bearer(role: Role = 'ADMIN', id = ADMIN_ID): string {
  return `Bearer ${signAccessToken({ id, role })}`;
}

function binaryParser(res: request.Response, callback: (err: Error | null, body: Buffer) => void) {
  const stream = res as unknown as NodeJS.ReadableStream;
  const chunks: Buffer[] = [];
  stream.on('data', (chunk: Buffer) => chunks.push(Buffer.from(chunk)));
  stream.on('end', () => callback(null, Buffer.concat(chunks)));
  stream.on('error', (err: Error) => callback(err, Buffer.alloc(0)));
}

const app = createApp();

describe('GET /api/admin/reports/:type.xlsx (integración HTTP)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('devuelve 401 sin autenticación y 403 para MEMBER y TRAINER', async () => {
    expect((await request(app).get('/api/admin/reports/ingresos.xlsx')).status).toBe(401);
    expect(
      (
        await request(app)
          .get('/api/admin/reports/ingresos.xlsx')
          .set('Authorization', bearer('MEMBER'))
      ).status,
    ).toBe(403);
    expect(
      (
        await request(app)
          .get('/api/admin/reports/ingresos.xlsx')
          .set('Authorization', bearer('TRAINER'))
      ).status,
    ).toBe(403);
  });

  it('devuelve 400 JSON estándar si el tipo o el rango de fechas son inválidos', async () => {
    const badType = await request(app)
      .get('/api/admin/reports/inexistente.xlsx')
      .set('Authorization', bearer('ADMIN'));
    expect(badType.status).toBe(400);
    expect(badType.body.error.code).toBe('VALIDATION_ERROR');

    const badExt = await request(app)
      .get('/api/admin/reports/ingresos')
      .set('Authorization', bearer('ADMIN'));
    expect(badExt.status).toBe(400);
    expect(badExt.body.error.code).toBe('VALIDATION_ERROR');

    const badRange = await request(app)
      .get('/api/admin/reports/ingresos.xlsx?from=2026-12-20&to=2026-12-01')
      .set('Authorization', bearer('ADMIN'));
    expect(badRange.status).toBe(400);
    expect(badRange.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('descarga un .xlsx válido por streaming con cabeceras HTTP y contenido íntegro', async () => {
    vi.mocked(reportRepository.findApprovedPaymentsBatch).mockResolvedValueOnce([
      {
        id: 'pay-http-1',
        amount: new Prisma.Decimal(30000),
        method: PaymentMethod.CASH,
        externalId: null,
        createdAt: new Date('2026-12-07T18:00:00.000Z'),
        invoice: {
          period: '2026-12',
          dueDate: new Date('2026-12-10T00:00:00.000Z'),
          member: { user: { firstName: 'Juan', lastName: 'Pérez', email: 'juan@gymtonic.local' } },
        },
        registeredBy: { firstName: 'Admin', lastName: 'Gym', email: 'admin@gymtonic.local' },
      },
    ]);

    const res = await request(app)
      .get('/api/admin/reports/ingresos.xlsx?from=2026-12-01&to=2026-12-31')
      .set('Authorization', bearer('ADMIN'))
      .buffer(true)
      .parse(binaryParser);

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain(
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    expect(res.headers['content-disposition']).toBe(
      'attachment; filename="reporte-ingresos-2026-12-01-a-2026-12-31.xlsx"',
    );
    expect(res.headers['cache-control']).toBe('private, no-store');

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(res.body);
    const sheet = wb.getWorksheet('Ingresos')!;
    expect(sheet.getRow(5).getCell(3).value).toBe('Juan Pérez');
    expect(sheet.getRow(6).getCell(1).value).toBe('TOTAL');
    expect(sheet.getRow(6).getCell(8).value).toBe(30000);
  });

  it('descarga el reporte multi-hoja de dashboard y soporta alias con tilde en URL', async () => {
    vi.mocked(dashboardService.getDashboard).mockResolvedValueOnce({
      range: { from: '2026-12-01', to: '2026-12-31' },
      members: { active: 10, new: 2, left: 0 },
      delinquency: { members: 1, amountOwed: 30000 },
      monthly: [{ period: '2026-12', income: 90000, payments: 3, payroll: 40000, balance: 50000 }],
      access: {
        total: 4,
        byDay: [{ date: '2026-12-08', count: 4 }],
        byHour: Array.from({ length: 24 }, (_, hour) => ({ hour, count: hour === 18 ? 4 : 0 })),
      },
    });

    const dashRes = await request(app)
      .get('/api/admin/reports/dashboard.xlsx?from=2026-12-01&to=2026-12-31')
      .set('Authorization', bearer('ADMIN'))
      .buffer(true)
      .parse(binaryParser);

    expect(dashRes.status).toBe(200);
    const dashWb = new ExcelJS.Workbook();
    await dashWb.xlsx.load(dashRes.body);
    expect(dashWb.worksheets).toHaveLength(4);

    vi.mocked(reportRepository.findPayrollsBatch).mockResolvedValueOnce([]);
    const nominaRes = await request(app)
      .get(`/api/admin/reports/${encodeURIComponent('nómina.xlsx')}?from=2026-12-01&to=2026-12-31`)
      .set('Authorization', bearer('ADMIN'))
      .buffer(true)
      .parse(binaryParser);

    expect(nominaRes.status).toBe(200);
    expect(nominaRes.headers['content-disposition']).toContain('reporte-nomina-');
  });
});
