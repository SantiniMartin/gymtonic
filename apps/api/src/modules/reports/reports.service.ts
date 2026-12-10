import type { Writable } from 'node:stream';
import { AccessResult, PaymentMethod, PayrollStatus } from '@prisma/client';
import type { MemberPaymentStatus } from '../billing/billing.dto.js';
import { computeMemberPaymentSummary } from '../billing/billing.service.js';
import type { DashboardQueryDto } from '../dashboard/dashboard.dto.js';
import { dashboardService } from '../dashboard/dashboard.service.js';
import type { ReportType } from './reports.dto.js';
import {
  commitDataRow,
  commitTotalRowAndSheet,
  createStreamingWorkbook,
  initReportSheet,
  toArgentinaExcelDate,
  toDateOnlyExcelDate,
  type SheetColumnSpec,
} from './reports.excel.js';
import {
  reportRepository,
  type AccessReportRow,
  type IncomePaymentRow,
  type PayrollReportRow,
} from './reports.repository.js';

const STREAM_BATCH_SIZE = 500;

const round2 = (value: number): number => Math.round(value * 100) / 100;

const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  CASH: 'Efectivo',
  TRANSFER: 'Transferencia',
  MERCADOPAGO: 'Mercado Pago',
};

const MEMBER_PAYMENT_STATUS_LABELS: Record<MemberPaymentStatus, string> = {
  UP_TO_DATE: 'Al día',
  DUE_SOON: 'Vence pronto',
  DEBT_ONE: 'Adeuda 1 cuota',
  DEBT_TWO_OR_MORE: 'Adeuda 2+ (Bloqueado)',
};

const STATUS_SEVERITY: Record<MemberPaymentStatus, number> = {
  DEBT_TWO_OR_MORE: 0,
  DEBT_ONE: 1,
  DUE_SOON: 2,
  UP_TO_DATE: 3,
};

const PAYROLL_STATUS_LABELS: Record<PayrollStatus, string> = {
  PENDING: 'Pendiente',
  PAID: 'Pagada',
};

const ACCESS_RESULT_LABELS: Record<AccessResult, string> = {
  ALLOWED: 'Permitido',
  WARNED: 'Permitido con aviso',
  DENIED: 'Denegado',
};

function fullName(user: { firstName: string; lastName: string }): string {
  return `${user.firstName} ${user.lastName}`;
}

// ───────────────────────── Definición de columnas ─────────────────────────

const INCOME_COLUMNS: readonly SheetColumnSpec[] = [
  { header: 'Fecha y Hora', key: 'createdAt', format: 'DATETIME', minWidth: 19 },
  { header: 'Período Cuota', key: 'period', format: 'TEXT', minWidth: 14 },
  { header: 'Socio', key: 'member', format: 'TEXT', minWidth: 22 },
  { header: 'Email Socio', key: 'email', format: 'TEXT', minWidth: 26 },
  { header: 'Medio de Pago', key: 'method', format: 'TEXT', minWidth: 16 },
  { header: 'Registrado por', key: 'registeredBy', format: 'TEXT', minWidth: 22 },
  { header: 'Referencia', key: 'externalId', format: 'TEXT', minWidth: 18 },
  { header: 'Monto', key: 'amount', format: 'CURRENCY', minWidth: 16 },
];

const PAYMENT_STATUS_COLUMNS: readonly SheetColumnSpec[] = [
  { header: 'Socio', key: 'member', format: 'TEXT', minWidth: 22 },
  { header: 'Email', key: 'email', format: 'TEXT', minWidth: 26 },
  { header: 'Teléfono', key: 'phone', format: 'TEXT', minWidth: 15 },
  { header: 'Estado de Pago', key: 'status', format: 'TEXT', minWidth: 22 },
  { header: 'Cuotas Vencidas', key: 'overdueCount', format: 'INTEGER', minWidth: 16 },
  { header: 'Monto Vencido', key: 'overdueAmount', format: 'CURRENCY', minWidth: 16 },
  { header: 'Saldo Pendiente', key: 'balance', format: 'CURRENCY', minWidth: 16 },
  { header: 'Total Pagado', key: 'totalPaid', format: 'CURRENCY', minWidth: 16 },
  { header: 'Último Pago (Fecha)', key: 'lastPaymentAt', format: 'DATE', minWidth: 18 },
  { header: 'Último Pago (Monto)', key: 'lastPaymentAmount', format: 'CURRENCY', minWidth: 18 },
  { header: 'Próximo Vencimiento', key: 'nextDueDate', format: 'DATE', minWidth: 19 },
];

const PAYROLL_COLUMNS: readonly SheetColumnSpec[] = [
  { header: 'Período', key: 'period', format: 'TEXT', minWidth: 12 },
  { header: 'Entrenador', key: 'trainer', format: 'TEXT', minWidth: 22 },
  { header: 'Email', key: 'email', format: 'TEXT', minWidth: 26 },
  { header: 'Horas Trabajadas', key: 'hours', format: 'DECIMAL', minWidth: 17 },
  { header: 'Alumnos Activos', key: 'students', format: 'INTEGER', minWidth: 16 },
  { header: 'Monto Horas', key: 'hoursAmount', format: 'CURRENCY', minWidth: 16 },
  { header: 'Monto Alumnos', key: 'studentsAmount', format: 'CURRENCY', minWidth: 16 },
  { header: 'Total Liquidación', key: 'total', format: 'CURRENCY', minWidth: 18 },
  { header: 'Estado', key: 'status', format: 'TEXT', minWidth: 14 },
  { header: 'Fecha de Pago', key: 'paidAt', format: 'DATE', minWidth: 15 },
];

const ACCESS_COLUMNS: readonly SheetColumnSpec[] = [
  { header: 'Fecha y Hora', key: 'scannedAt', format: 'DATETIME', minWidth: 19 },
  { header: 'Socio', key: 'member', format: 'TEXT', minWidth: 22 },
  { header: 'Email', key: 'email', format: 'TEXT', minWidth: 26 },
  { header: 'Resultado', key: 'result', format: 'TEXT', minWidth: 20 },
  { header: 'Cuotas Impagas', key: 'unpaidInvoices', format: 'INTEGER', minWidth: 15 },
  { header: 'Motivo / Detalle', key: 'reason', format: 'TEXT', minWidth: 28 },
];

function mapIncomeRow(p: IncomePaymentRow): unknown[] {
  const memberUser = p.invoice.member.user;
  const actor = p.registeredBy ? fullName(p.registeredBy) : 'Online / Automático';
  return [
    toArgentinaExcelDate(p.createdAt),
    p.invoice.period,
    fullName(memberUser),
    memberUser.email,
    PAYMENT_METHOD_LABELS[p.method],
    actor,
    p.externalId ?? '—',
    round2(p.amount.toNumber()),
  ];
}

function mapPayrollRow(p: PayrollReportRow): unknown[] {
  const trainerUser = p.trainer.user;
  return [
    p.period,
    fullName(trainerUser),
    trainerUser.email,
    round2(p.hoursWorked.toNumber()),
    p.studentsCount,
    round2(p.hoursAmount.toNumber()),
    round2(p.studentsAmount.toNumber()),
    round2(p.total.toNumber()),
    PAYROLL_STATUS_LABELS[p.status],
    p.paidAt ? toArgentinaExcelDate(p.paidAt) : '—',
  ];
}

function mapAccessRow(a: AccessReportRow): unknown[] {
  const memberUser = a.member.user;
  return [
    toArgentinaExcelDate(a.scannedAt),
    fullName(memberUser),
    memberUser.email,
    ACCESS_RESULT_LABELS[a.result],
    a.unpaidInvoices,
    a.reason ?? 'Cuota al día',
  ];
}

export class ReportService {
  /**
   * Genera el archivo `.xlsx` correspondiente a `type` escribiéndolo por streaming sobre `out`.
   */
  async writeReport(
    type: ReportType,
    query: DashboardQueryDto,
    out: Writable,
    now: Date = new Date(),
  ): Promise<void> {
    switch (type) {
      case 'ingresos':
        await this.writeIncomeReport(query, out);
        return;
      case 'estado-pagos':
        await this.writePaymentStatusReport(query, out, now);
        return;
      case 'nomina':
        await this.writePayrollReport(query, out);
        return;
      case 'accesos':
        await this.writeAccessReport(query, out);
        return;
      case 'dashboard':
        await this.writeDashboardReport(query, out, now);
        return;
    }
  }

  private async writeIncomeReport(query: DashboardQueryDto, out: Writable): Promise<void> {
    const firstBatch = await reportRepository.findApprovedPaymentsBatch({
      from: query.fromDate,
      toExclusive: query.toExclusive,
      skip: 0,
      take: STREAM_BATCH_SIZE,
    });
    const firstMapped = firstBatch.map(mapIncomeRow);

    const workbook = createStreamingWorkbook(out);
    const sheet = initReportSheet({
      workbook,
      sheetName: 'Ingresos',
      title: 'GYM TONIC · Reporte de Ingresos',
      range: { from: query.from, to: query.to },
      columns: INCOME_COLUMNS,
      sampleRows: firstMapped,
    });

    let totalPayments = 0;
    let totalAmount = 0;

    const processRows = (rows: IncomePaymentRow[], mappedRows?: unknown[][]) => {
      rows.forEach((raw, idx) => {
        const values = mappedRows ? mappedRows[idx]! : mapIncomeRow(raw);
        commitDataRow(sheet, INCOME_COLUMNS, values);
        totalPayments += 1;
        totalAmount += raw.amount.toNumber();
      });
    };

    processRows(firstBatch, firstMapped);

    let skip = firstBatch.length;
    let lastLen = firstBatch.length;
    while (lastLen === STREAM_BATCH_SIZE) {
      const batch = await reportRepository.findApprovedPaymentsBatch({
        from: query.fromDate,
        toExclusive: query.toExclusive,
        skip,
        take: STREAM_BATCH_SIZE,
      });
      processRows(batch);
      skip += batch.length;
      lastLen = batch.length;
    }

    commitTotalRowAndSheet(sheet, INCOME_COLUMNS, [
      'TOTAL',
      '',
      `${totalPayments} pagos aprobados`,
      '',
      '',
      '',
      '',
      round2(totalAmount),
    ]);
    await workbook.commit();
  }

  private async writePaymentStatusReport(
    query: DashboardQueryDto,
    out: Writable,
    now: Date,
  ): Promise<void> {
    const members = await reportRepository.findMembersWithBilling();

    const evaluated = members
      .map((m) => ({
        user: m.user,
        summary: computeMemberPaymentSummary(m.invoices, now),
      }))
      .sort((a, b) => {
        const sev =
          STATUS_SEVERITY[a.summary.paymentStatus] - STATUS_SEVERITY[b.summary.paymentStatus];
        if (sev !== 0) return sev;
        return `${a.user.lastName} ${a.user.firstName}`.localeCompare(
          `${b.user.lastName} ${b.user.firstName}`,
        );
      });

    const mappedRows = evaluated.map(({ user, summary }) => [
      fullName(user),
      user.email,
      user.phone ?? '—',
      MEMBER_PAYMENT_STATUS_LABELS[summary.paymentStatus],
      summary.overdueInvoicesCount,
      round2(summary.overdueAmount),
      round2(summary.balance),
      round2(summary.totalPaidAmount),
      summary.lastPaymentAt ? toArgentinaExcelDate(new Date(summary.lastPaymentAt)) : '—',
      summary.lastPaymentAmount !== null ? round2(summary.lastPaymentAmount) : '—',
      summary.nextDueDate ? toDateOnlyExcelDate(summary.nextDueDate) : '—',
    ]);

    const workbook = createStreamingWorkbook(out);
    const sheet = initReportSheet({
      workbook,
      sheetName: 'Estado de Pagos',
      title: 'GYM TONIC · Estado de Pagos de Socios',
      range: { from: query.from, to: query.to },
      columns: PAYMENT_STATUS_COLUMNS,
      sampleRows: mappedRows.slice(0, STREAM_BATCH_SIZE),
    });

    let totalOverdueCount = 0;
    let totalOverdueAmount = 0;
    let totalBalance = 0;
    let totalPaid = 0;

    evaluated.forEach(({ summary }, idx) => {
      commitDataRow(sheet, PAYMENT_STATUS_COLUMNS, mappedRows[idx]!);
      totalOverdueCount += summary.overdueInvoicesCount;
      totalOverdueAmount += summary.overdueAmount;
      totalBalance += summary.balance;
      totalPaid += summary.totalPaidAmount;
    });

    commitTotalRowAndSheet(sheet, PAYMENT_STATUS_COLUMNS, [
      'TOTAL',
      `${evaluated.length} socios`,
      '',
      '',
      totalOverdueCount,
      round2(totalOverdueAmount),
      round2(totalBalance),
      round2(totalPaid),
      '',
      '',
      '',
    ]);
    await workbook.commit();
  }

  private async writePayrollReport(query: DashboardQueryDto, out: Writable): Promise<void> {
    const firstBatch = await reportRepository.findPayrollsBatch({
      fromPeriod: query.fromPeriod,
      toPeriod: query.toPeriod,
      skip: 0,
      take: STREAM_BATCH_SIZE,
    });
    const firstMapped = firstBatch.map(mapPayrollRow);

    const workbook = createStreamingWorkbook(out);
    const sheet = initReportSheet({
      workbook,
      sheetName: 'Nómina',
      title: 'GYM TONIC · Reporte de Nómina de Entrenadores',
      range: { from: query.from, to: query.to },
      columns: PAYROLL_COLUMNS,
      sampleRows: firstMapped,
    });

    let totalHours = 0;
    let totalStudents = 0;
    let totalHoursAmount = 0;
    let totalStudentsAmount = 0;
    let grandTotal = 0;
    let paidCount = 0;
    let totalRows = 0;

    const processRows = (rows: PayrollReportRow[], mappedRows?: unknown[][]) => {
      rows.forEach((raw, idx) => {
        const values = mappedRows ? mappedRows[idx]! : mapPayrollRow(raw);
        commitDataRow(sheet, PAYROLL_COLUMNS, values);
        totalRows += 1;
        totalHours += raw.hoursWorked.toNumber();
        totalStudents += raw.studentsCount;
        totalHoursAmount += raw.hoursAmount.toNumber();
        totalStudentsAmount += raw.studentsAmount.toNumber();
        grandTotal += raw.total.toNumber();
        if (raw.status === PayrollStatus.PAID) paidCount += 1;
      });
    };

    processRows(firstBatch, firstMapped);

    let skip = firstBatch.length;
    let lastLen = firstBatch.length;
    while (lastLen === STREAM_BATCH_SIZE) {
      const batch = await reportRepository.findPayrollsBatch({
        fromPeriod: query.fromPeriod,
        toPeriod: query.toPeriod,
        skip,
        take: STREAM_BATCH_SIZE,
      });
      processRows(batch);
      skip += batch.length;
      lastLen = batch.length;
    }

    commitTotalRowAndSheet(sheet, PAYROLL_COLUMNS, [
      'TOTAL',
      `${totalRows} liquidaciones`,
      '',
      round2(totalHours),
      totalStudents,
      round2(totalHoursAmount),
      round2(totalStudentsAmount),
      round2(grandTotal),
      `${paidCount} pagadas`,
      '',
    ]);
    await workbook.commit();
  }

  private async writeAccessReport(query: DashboardQueryDto, out: Writable): Promise<void> {
    const firstBatch = await reportRepository.findAccessLogsBatch({
      from: query.fromDate,
      toExclusive: query.toExclusive,
      skip: 0,
      take: STREAM_BATCH_SIZE,
    });
    const firstMapped = firstBatch.map(mapAccessRow);

    const workbook = createStreamingWorkbook(out);
    const sheet = initReportSheet({
      workbook,
      sheetName: 'Accesos',
      title: 'GYM TONIC · Reporte de Ingresos QR',
      range: { from: query.from, to: query.to },
      columns: ACCESS_COLUMNS,
      sampleRows: firstMapped,
    });

    let totalScans = 0;
    let allowedCount = 0;
    let warnedCount = 0;
    let deniedCount = 0;
    let totalUnpaidRefs = 0;

    const processRows = (rows: AccessReportRow[], mappedRows?: unknown[][]) => {
      rows.forEach((raw, idx) => {
        const values = mappedRows ? mappedRows[idx]! : mapAccessRow(raw);
        commitDataRow(sheet, ACCESS_COLUMNS, values);
        totalScans += 1;
        totalUnpaidRefs += raw.unpaidInvoices;
        if (raw.result === AccessResult.ALLOWED) allowedCount += 1;
        else if (raw.result === AccessResult.WARNED) warnedCount += 1;
        else deniedCount += 1;
      });
    };

    processRows(firstBatch, firstMapped);

    let skip = firstBatch.length;
    let lastLen = firstBatch.length;
    while (lastLen === STREAM_BATCH_SIZE) {
      const batch = await reportRepository.findAccessLogsBatch({
        from: query.fromDate,
        toExclusive: query.toExclusive,
        skip,
        take: STREAM_BATCH_SIZE,
      });
      processRows(batch);
      skip += batch.length;
      lastLen = batch.length;
    }

    commitTotalRowAndSheet(sheet, ACCESS_COLUMNS, [
      'TOTAL',
      `${totalScans} escaneos`,
      '',
      `${allowedCount} OK / ${warnedCount} aviso / ${deniedCount} deneg.`,
      totalUnpaidRefs,
      '',
    ]);
    await workbook.commit();
  }

  private async writeDashboardReport(
    query: DashboardQueryDto,
    out: Writable,
    now: Date,
  ): Promise<void> {
    const data = await dashboardService.getDashboard(query, now);
    const range = data.range;

    const totalIncome = round2(data.monthly.reduce((sum, r) => sum + r.income, 0));
    const totalPayments = data.monthly.reduce((sum, r) => sum + r.payments, 0);
    const totalPayroll = round2(data.monthly.reduce((sum, r) => sum + r.payroll, 0));
    const totalBalance = round2(totalIncome - totalPayroll);

    const workbook = createStreamingWorkbook(out);

    // ── Hoja 1: Resumen KPIs ──
    const kpiCols: readonly SheetColumnSpec[] = [
      { header: 'Indicador', key: 'metric', format: 'TEXT', minWidth: 34 },
      { header: 'Valor', key: 'value', format: 'INTEGER', minWidth: 18 },
      { header: 'Monto ($ ARS)', key: 'amount', format: 'CURRENCY', minWidth: 20 },
    ];
    const kpiRows: unknown[][] = [
      ['Socios activos hoy', data.members.active, ''],
      ['Altas de socios en el rango', data.members.new, ''],
      ['Bajas de socios en el rango', data.members.left, ''],
      ['Socios con deuda vencida', data.delinquency.members, data.delinquency.amountOwed],
      ['Ingresos por pagos aprobados', totalPayments, totalIncome],
      ['Nómina abonada en el rango', '', totalPayroll],
      ['Ingresos al gimnasio (QR habilitados)', data.access.total, ''],
    ];
    const kpiSheet = initReportSheet({
      workbook,
      sheetName: 'Resumen KPIs',
      title: 'GYM TONIC · Resumen Ejecutivo del Gimnasio',
      range,
      columns: kpiCols,
      sampleRows: kpiRows,
    });
    for (const r of kpiRows) commitDataRow(kpiSheet, kpiCols, r);
    commitTotalRowAndSheet(kpiSheet, kpiCols, [
      'BALANCE NETO (INGRESOS - NÓMINA)',
      totalPayments,
      totalBalance,
    ]);

    // ── Hoja 2: Ingresos vs Nómina por mes ──
    const monthlyCols: readonly SheetColumnSpec[] = [
      { header: 'Período', key: 'period', format: 'TEXT', minWidth: 14 },
      { header: 'Pagos Aprobados', key: 'payments', format: 'INTEGER', minWidth: 18 },
      { header: 'Ingresos', key: 'income', format: 'CURRENCY', minWidth: 18 },
      { header: 'Nómina Pagada', key: 'payroll', format: 'CURRENCY', minWidth: 18 },
      { header: 'Balance Neto', key: 'balance', format: 'CURRENCY', minWidth: 18 },
    ];
    const monthlyRows = data.monthly.map((m) => [
      m.period,
      m.payments,
      m.income,
      m.payroll,
      m.balance,
    ]);
    const monthlySheet = initReportSheet({
      workbook,
      sheetName: 'Ingresos vs Nómina',
      title: 'GYM TONIC · Evolución Mensual Ingresos vs. Nómina',
      range,
      columns: monthlyCols,
      sampleRows: monthlyRows,
    });
    for (const r of monthlyRows) commitDataRow(monthlySheet, monthlyCols, r);
    commitTotalRowAndSheet(monthlySheet, monthlyCols, [
      'TOTAL',
      totalPayments,
      totalIncome,
      totalPayroll,
      totalBalance,
    ]);

    // ── Hoja 3: Accesos por Día ──
    const byDayCols: readonly SheetColumnSpec[] = [
      { header: 'Fecha', key: 'date', format: 'DATE', minWidth: 16 },
      { header: 'Ingresos Habilitados', key: 'count', format: 'INTEGER', minWidth: 22 },
    ];
    const byDayRows = data.access.byDay.map((d) => [toDateOnlyExcelDate(d.date), d.count]);
    const byDaySheet = initReportSheet({
      workbook,
      sheetName: 'Accesos por Día',
      title: 'GYM TONIC · Ingresos al Gimnasio por Día',
      range,
      columns: byDayCols,
      sampleRows: byDayRows,
    });
    for (const r of byDayRows) commitDataRow(byDaySheet, byDayCols, r);
    commitTotalRowAndSheet(byDaySheet, byDayCols, ['TOTAL', data.access.total]);

    // ── Hoja 4: Accesos por Hora ──
    const byHourCols: readonly SheetColumnSpec[] = [
      { header: 'Franja Horaria', key: 'hour', format: 'TEXT', minWidth: 18 },
      { header: 'Ingresos Habilitados', key: 'count', format: 'INTEGER', minWidth: 22 },
    ];
    const byHourRows = data.access.byHour.map((h) => {
      const hh = String(h.hour).padStart(2, '0');
      return [`${hh}:00 - ${hh}:59`, h.count];
    });
    const byHourTotal = data.access.byHour.reduce((sum, h) => sum + h.count, 0);
    const byHourSheet = initReportSheet({
      workbook,
      sheetName: 'Accesos por Hora',
      title: 'GYM TONIC · Distribución Horaria de Ingresos',
      range,
      columns: byHourCols,
      sampleRows: byHourRows,
    });
    for (const r of byHourRows) commitDataRow(byHourSheet, byHourCols, r);
    commitTotalRowAndSheet(byHourSheet, byHourCols, ['TOTAL', byHourTotal]);

    await workbook.commit();
  }
}

export const reportService = new ReportService();
