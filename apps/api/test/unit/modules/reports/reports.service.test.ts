import { PassThrough } from 'node:stream';
import {
  AccessResult,
  InvoiceStatus,
  PaymentMethod,
  PaymentStatus,
  PayrollStatus,
  Prisma,
} from '@prisma/client';
import ExcelJS from 'exceljs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { dashboardService } from '../../../../src/modules/dashboard/dashboard.service.js';
import { ReportQueryDto, type ReportType } from '../../../../src/modules/reports/reports.dto.js';
import { EXCEL_FORMATS } from '../../../../src/modules/reports/reports.excel.js';
import { reportRepository } from '../../../../src/modules/reports/reports.repository.js';
import { reportService } from '../../../../src/modules/reports/reports.service.js';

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

const NOW = new Date('2026-12-09T15:00:00.000Z');
const QUERY = ReportQueryDto.fromQuery({ from: '2026-11-01', to: '2026-12-31' }, NOW);

async function renderWorkbook(type: ReportType, query = QUERY): Promise<ExcelJS.Workbook> {
  const stream = new PassThrough();
  const chunks: Buffer[] = [];
  stream.on('data', (chunk: Buffer) => chunks.push(Buffer.from(chunk)));

  const done = new Promise<Buffer>((resolve, reject) => {
    stream.on('end', () => resolve(Buffer.concat(chunks)));
    stream.on('error', reject);
  });

  await reportService.writeReport(type, query, stream, NOW);
  const buffer = await done;

  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer as unknown as ExcelJS.Buffer);
  return wb;
}

describe('ReportService (generación Excel por streaming)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('exporta reporte de ingresos con formato moneda/fecha, encabezados en negrita y total exacto', async () => {
    vi.mocked(reportRepository.findApprovedPaymentsBatch).mockResolvedValueOnce([
      {
        id: 'pay-1',
        amount: new Prisma.Decimal(30000),
        method: PaymentMethod.CASH,
        externalId: null,
        createdAt: new Date('2026-12-05T21:30:00.000Z'), // 18:30 en Argentina (UTC-3)
        invoice: {
          period: '2026-12',
          dueDate: new Date('2026-12-10T00:00:00.000Z'),
          member: {
            user: { firstName: 'Juan', lastName: 'Pérez', email: 'juan.perez@gymtonic.local' },
          },
        },
        registeredBy: { firstName: 'Martín', lastName: 'Admin', email: 'admin@gymtonic.local' },
      },
      {
        id: 'pay-2',
        amount: new Prisma.Decimal(28500.5),
        method: PaymentMethod.MERCADOPAGO,
        externalId: 'MP-9912',
        createdAt: new Date('2026-12-07T14:15:00.000Z'),
        invoice: {
          period: '2026-11',
          dueDate: new Date('2026-11-10T00:00:00.000Z'),
          member: {
            user: {
              firstName: 'Sofía',
              lastName: 'Martínez',
              email: 'sofia.martinez@gymtonic.local',
            },
          },
        },
        registeredBy: null,
      },
    ]);

    const wb = await renderWorkbook('ingresos');
    const sheet = wb.getWorksheet('Ingresos')!;
    expect(sheet).toBeDefined();

    // Fila 4: encabezados en negrita y columnas ajustadas
    const headerRow = sheet.getRow(4);
    expect(headerRow.getCell(1).value).toBe('Fecha y Hora');
    expect(headerRow.getCell(8).value).toBe('Monto');
    expect(headerRow.getCell(1).font?.bold).toBe(true);
    expect((sheet.getColumn(4).width ?? 0) >= 26).toBe(true);

    // Fila 5: primer pago con hora convertida a UTC-3 (18:30) y formato moneda
    const firstDataRow = sheet.getRow(5);
    expect(firstDataRow.getCell(1).value).toEqual(new Date('2026-12-05T18:30:00.000Z'));
    expect(firstDataRow.getCell(1).numFmt).toBe(EXCEL_FORMATS.DATETIME);
    expect(firstDataRow.getCell(3).value).toBe('Juan Pérez');
    expect(firstDataRow.getCell(5).value).toBe('Efectivo');
    expect(firstDataRow.getCell(8).value).toBe(30000);
    expect(firstDataRow.getCell(8).numFmt).toBe(EXCEL_FORMATS.CURRENCY);

    // Fila 7: fila TOTAL en negrita con la suma exacta 58500.5
    const totalRow = sheet.getRow(7);
    expect(totalRow.getCell(1).value).toBe('TOTAL');
    expect(totalRow.getCell(1).font?.bold).toBe(true);
    expect(totalRow.getCell(3).value).toBe('2 pagos aprobados');
    expect(totalRow.getCell(8).value).toBe(58500.5);
    expect(totalRow.getCell(8).numFmt).toBe(EXCEL_FORMATS.CURRENCY);
  });

  it('procesa múltiples lotes en streaming cuando supera 500 registros', async () => {
    const makeBatch = (count: number, startIdx: number) =>
      Array.from({ length: count }, (_, i) => ({
        id: `pay-${startIdx + i}`,
        amount: new Prisma.Decimal(1000),
        method: PaymentMethod.TRANSFER,
        externalId: null,
        createdAt: new Date('2026-12-01T15:00:00.000Z'),
        invoice: {
          period: '2026-12',
          dueDate: new Date('2026-12-10T00:00:00.000Z'),
          member: {
            user: { firstName: 'Socio', lastName: `#${startIdx + i}`, email: 's@gymtonic.local' },
          },
        },
        registeredBy: null,
      }));

    vi.mocked(reportRepository.findApprovedPaymentsBatch)
      .mockResolvedValueOnce(makeBatch(500, 0))
      .mockResolvedValueOnce(makeBatch(500, 500))
      .mockResolvedValueOnce(makeBatch(120, 1000));

    const wb = await renderWorkbook('ingresos');
    const sheet = wb.getWorksheet('Ingresos')!;

    expect(reportRepository.findApprovedPaymentsBatch).toHaveBeenCalledTimes(3);
    expect(reportRepository.findApprovedPaymentsBatch).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ skip: 500, take: 500 }),
    );
    expect(reportRepository.findApprovedPaymentsBatch).toHaveBeenNthCalledWith(
      3,
      expect.objectContaining({ skip: 1000, take: 500 }),
    );

    // 4 filas de cabecera + 1120 filas de datos + 1 fila TOTAL = 1125
    const totalRow = sheet.getRow(1125);
    expect(totalRow.getCell(1).value).toBe('TOTAL');
    expect(totalRow.getCell(3).value).toBe('1120 pagos aprobados');
    expect(totalRow.getCell(8).value).toBe(1120000);
  });

  it('exporta estado de pagos ordenado por severidad de morosidad y suma saldos', async () => {
    vi.mocked(reportRepository.findMembersWithBilling).mockResolvedValueOnce([
      {
        userId: 'u-ok',
        membershipStartDate: new Date('2026-07-01T00:00:00.000Z'),
        user: {
          id: 'u-ok',
          firstName: 'Juan',
          lastName: 'Pérez',
          email: 'juan@gymtonic.local',
          phone: '3624001122',
          status: 'ACTIVE',
        },
        invoices: [
          {
            id: 'inv-ok',
            memberId: 'u-ok',
            period: '2026-12',
            amount: new Prisma.Decimal(30000),
            dueDate: new Date('2026-12-20T00:00:00.000Z'),
            status: InvoiceStatus.PAID,
            paidAt: new Date('2026-12-05T12:00:00.000Z'),
            createdAt: new Date('2026-12-01T00:00:00.000Z'),
            updatedAt: new Date('2026-12-05T12:00:00.000Z'),
            payments: [
              {
                id: 'p-ok',
                invoiceId: 'inv-ok',
                method: PaymentMethod.CASH,
                status: PaymentStatus.APPROVED,
                amount: new Prisma.Decimal(30000),
                externalId: null,
                rawPayload: null,
                registeredById: null,
                createdAt: new Date('2026-12-05T12:00:00.000Z'),
                updatedAt: new Date('2026-12-05T12:00:00.000Z'),
              },
            ],
          },
        ],
      },
      {
        userId: 'u-debt',
        membershipStartDate: new Date('2026-07-01T00:00:00.000Z'),
        user: {
          id: 'u-debt',
          firstName: 'Martín',
          lastName: 'López',
          email: 'martin@gymtonic.local',
          phone: null,
          status: 'ACTIVE',
        },
        invoices: [
          {
            id: 'inv-1',
            memberId: 'u-debt',
            period: '2026-11',
            amount: new Prisma.Decimal(28000),
            dueDate: new Date('2026-11-10T00:00:00.000Z'),
            status: InvoiceStatus.OVERDUE,
            paidAt: null,
            createdAt: new Date('2026-11-01T00:00:00.000Z'),
            updatedAt: new Date('2026-11-11T00:00:00.000Z'),
            payments: [],
          },
          {
            id: 'inv-2',
            memberId: 'u-debt',
            period: '2026-12',
            amount: new Prisma.Decimal(30000),
            dueDate: new Date('2026-12-01T00:00:00.000Z'),
            status: InvoiceStatus.OVERDUE,
            paidAt: null,
            createdAt: new Date('2026-12-01T00:00:00.000Z'),
            updatedAt: new Date('2026-12-02T00:00:00.000Z'),
            payments: [],
          },
        ],
      },
    ]);

    const wb = await renderWorkbook('estado-pagos');
    const sheet = wb.getWorksheet('Estado de Pagos')!;

    // Martín López (2+ vencidas) aparece primero por severidad
    expect(sheet.getRow(5).getCell(1).value).toBe('Martín López');
    expect(sheet.getRow(5).getCell(4).value).toBe('Adeuda 2+ (Bloqueado)');
    expect(sheet.getRow(5).getCell(5).value).toBe(2);
    expect(sheet.getRow(5).getCell(6).value).toBe(58000);

    // Juan Pérez (Al día) aparece segundo
    expect(sheet.getRow(6).getCell(1).value).toBe('Juan Pérez');
    expect(sheet.getRow(6).getCell(4).value).toBe('Al día');
    expect(sheet.getRow(6).getCell(8).value).toBe(30000);

    // Totales en fila 7
    const totalRow = sheet.getRow(7);
    expect(totalRow.getCell(5).value).toBe(2);
    expect(totalRow.getCell(6).value).toBe(58000);
    expect(totalRow.getCell(7).value).toBe(58000);
    expect(totalRow.getCell(8).value).toBe(30000);
  });

  it('exporta nómina de entrenadores con horas, alumnos y totales exactos', async () => {
    vi.mocked(reportRepository.findPayrollsBatch).mockResolvedValueOnce([
      {
        id: 'pr-1',
        period: '2026-12',
        hoursWorked: new Prisma.Decimal(84.5),
        studentsCount: 12,
        hoursAmount: new Prisma.Decimal(464750),
        studentsAmount: new Prisma.Decimal(186000),
        total: new Prisma.Decimal(650750),
        status: PayrollStatus.PAID,
        paidAt: new Date('2026-12-05T18:00:00.000Z'),
        trainer: {
          user: { firstName: 'Laura', lastName: 'Gómez', email: 'laura@gymtonic.local' },
        },
      },
      {
        id: 'pr-2',
        period: '2026-12',
        hoursWorked: new Prisma.Decimal(64),
        studentsCount: 9,
        hoursAmount: new Prisma.Decimal(332800),
        studentsAmount: new Prisma.Decimal(132200),
        total: new Prisma.Decimal(465000),
        status: PayrollStatus.PENDING,
        paidAt: null,
        trainer: {
          user: { firstName: 'Diego', lastName: 'Ruiz', email: 'diego@gymtonic.local' },
        },
      },
    ]);

    const wb = await renderWorkbook('nomina');
    const sheet = wb.getWorksheet('Nómina')!;
    const totalRow = sheet.getRow(7);

    expect(totalRow.getCell(4).value).toBe(148.5);
    expect(totalRow.getCell(5).value).toBe(21);
    expect(totalRow.getCell(6).value).toBe(797550);
    expect(totalRow.getCell(7).value).toBe(318200);
    expect(totalRow.getCell(8).value).toBe(1115750);
    expect(totalRow.getCell(9).value).toBe('1 pagadas');
  });

  it('exporta accesos QR con conteo desglosado por resultado', async () => {
    vi.mocked(reportRepository.findAccessLogsBatch).mockResolvedValueOnce([
      {
        id: 'ac-1',
        scannedAt: new Date('2026-12-08T22:02:00.000Z'),
        result: AccessResult.ALLOWED,
        reason: null,
        unpaidInvoices: 0,
        member: { user: { firstName: 'Juan', lastName: 'Pérez', email: 'juan@gymtonic.local' } },
      },
      {
        id: 'ac-2',
        scannedAt: new Date('2026-12-08T22:05:00.000Z'),
        result: AccessResult.WARNED,
        reason: 'Adeuda 1 cuota',
        unpaidInvoices: 1,
        member: { user: { firstName: 'Sofía', lastName: 'Martínez', email: 's@gymtonic.local' } },
      },
      {
        id: 'ac-3',
        scannedAt: new Date('2026-12-08T22:08:00.000Z'),
        result: AccessResult.DENIED,
        reason: 'Adeuda 2 cuotas',
        unpaidInvoices: 2,
        member: { user: { firstName: 'Martín', lastName: 'López', email: 'm@gymtonic.local' } },
      },
    ]);

    const wb = await renderWorkbook('accesos');
    const sheet = wb.getWorksheet('Accesos')!;
    const totalRow = sheet.getRow(8);

    expect(totalRow.getCell(2).value).toBe('3 escaneos');
    expect(totalRow.getCell(4).value).toBe('1 OK / 1 aviso / 1 deneg.');
    expect(totalRow.getCell(5).value).toBe(3);
  });

  it('exporta dashboard en 4 hojas con totales coherentes con DashboardService', async () => {
    vi.mocked(dashboardService.getDashboard).mockResolvedValueOnce({
      range: { from: '2026-11-01', to: '2026-12-31' },
      members: { active: 146, new: 14, left: 2 },
      delinquency: { members: 12, amountOwed: 410000 },
      monthly: [
        { period: '2026-11', income: 3800000, payments: 128, payroll: 1450000, balance: 2350000 },
        { period: '2026-12', income: 4380000, payments: 142, payroll: 1590000, balance: 2790000 },
      ],
      access: {
        total: 18,
        byDay: [
          { date: '2026-12-07', count: 10 },
          { date: '2026-12-08', count: 8 },
        ],
        byHour: Array.from({ length: 24 }, (_, hour) => ({
          hour,
          count: hour === 18 ? 10 : hour === 19 ? 8 : 0,
        })),
      },
    });

    const wb = await renderWorkbook('dashboard');
    expect(wb.worksheets.map((ws) => ws.name)).toEqual([
      'Resumen KPIs',
      'Ingresos vs Nómina',
      'Accesos por Día',
      'Accesos por Hora',
    ]);

    const kpiSheet = wb.getWorksheet('Resumen KPIs')!;
    expect(kpiSheet.getRow(5).getCell(2).value).toBe(146);
    // 4 cabecera + 7 KPIs + 1 fila Balance Neto = 12
    expect(kpiSheet.getRow(12).getCell(3).value).toBe(5140000);

    const monthlySheet = wb.getWorksheet('Ingresos vs Nómina')!;
    const monthlyTotal = monthlySheet.getRow(7);
    expect(monthlyTotal.getCell(2).value).toBe(270);
    expect(monthlyTotal.getCell(3).value).toBe(8180000);
    expect(monthlyTotal.getCell(4).value).toBe(3040000);
    expect(monthlyTotal.getCell(5).value).toBe(5140000);

    const byDaySheet = wb.getWorksheet('Accesos por Día')!;
    expect(byDaySheet.getRow(7).getCell(2).value).toBe(18);

    const byHourSheet = wb.getWorksheet('Accesos por Hora')!;
    // 4 cabecera + 24 horas + 1 TOTAL = 29
    expect(byHourSheet.getRow(29).getCell(2).value).toBe(18);
  });
});
