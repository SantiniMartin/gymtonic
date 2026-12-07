import {
  InvoiceStatus,
  NotificationChannel,
  NotificationType,
  PayrollStatus,
  Role,
  UserStatus,
} from '@prisma/client';
import { BUSINESS_RULES } from '../../config/business-rules.js';
import { prisma } from '../../db/prisma.js';
import type { SalaryResult } from '../../lib/salary.js';
import { auditRepository } from '../audit/audit.repository.js';
import type { AdminPayrollEntity, PayrollEntity, TrainerRatesEntity } from './payroll.dto.js';

const adminPayrollSelect = {
  id: true,
  trainerId: true,
  period: true,
  hoursWorked: true,
  studentsCount: true,
  hoursAmount: true,
  studentsAmount: true,
  total: true,
  status: true,
  paidAt: true,
  trainer: {
    select: {
      user: {
        select: { id: true, firstName: true, lastName: true, email: true },
      },
    },
  },
} as const;

/** Primer día del mes siguiente al período (YYYY-MM), en UTC. */
function startOfNextMonth(period: string): Date {
  const [year, month] = period.split('-').map(Number) as [number, number];
  return new Date(Date.UTC(year, month, 1));
}

function startOfPeriod(period: string): Date {
  const [year, month] = period.split('-').map(Number) as [number, number];
  return new Date(Date.UTC(year, month - 1, 1));
}

function startOfToday(): Date {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}

export class PayrollRepository {
  /** Tarifas del entrenador; null si no tiene perfil de entrenador. */
  findRates(trainerId: string): Promise<TrainerRatesEntity | null> {
    return prisma.trainerProfile.findUnique({
      where: { userId: trainerId },
      select: { hourlyRate: true, perStudentRate: true },
    });
  }

  /** Minutos trabajados en el período: solo turnos cerrados que empezaron dentro del mes. */
  async sumWorkedMinutes(trainerId: string, period: string): Promise<number> {
    const result = await prisma.trainerShift.aggregate({
      where: {
        trainerId,
        checkOut: { not: null },
        checkIn: { gte: startOfPeriod(period), lt: startOfNextMonth(period) },
      },
      _sum: { durationMinutes: true },
    });
    return result._sum.durationMinutes ?? 0;
  }

  /**
   * Alumnos activos del entrenador en el período: asignados a él, sin eliminar, con la
   * membresía iniciada antes de que termine el período, y con menos cuotas vencidas sin
   * pagar (del período o anteriores) que DEBT_WARNING_INVOICES.
   * Una cuota cuenta como vencida si su vencimiento es anterior a hoy y al fin del período.
   */
  async countActiveStudents(trainerId: string, period: string): Promise<number> {
    const nextMonth = startOfNextMonth(period);
    const today = startOfToday();
    const cutoff = today < nextMonth ? today : nextMonth;

    const students = await prisma.memberProfile.findMany({
      where: {
        trainerId,
        user: { deletedAt: null },
        membershipStartDate: { lt: nextMonth },
      },
      select: {
        _count: {
          select: {
            invoices: {
              where: {
                period: { lte: period },
                status: { not: InvoiceStatus.PAID },
                dueDate: { lt: cutoff },
              },
            },
          },
        },
      },
    });

    return students.filter((s) => s._count.invoices < BUSINESS_RULES.DEBT_WARNING_INVOICES).length;
  }

  /** Histórico de nóminas del entrenador, de la más reciente a la más antigua. */
  findPayrolls(trainerId: string): Promise<PayrollEntity[]> {
    return prisma.payroll.findMany({
      where: { trainerId },
      orderBy: { period: 'desc' },
      select: {
        id: true,
        period: true,
        hoursWorked: true,
        studentsCount: true,
        hoursAmount: true,
        studentsAmount: true,
        total: true,
        status: true,
        paidAt: true,
      },
    });
  }

  // ────────────────────────── Admin (#28) ──────────────────────────

  /** Entrenadores activos con perfil y tarifas para generar nómina. */
  findActiveTrainersWithRates() {
    return prisma.trainerProfile.findMany({
      where: {
        user: { role: Role.TRAINER, status: UserStatus.ACTIVE, deletedAt: null },
      },
      select: {
        userId: true,
        hourlyRate: true,
        perStudentRate: true,
      },
    });
  }

  /** Todas las nóminas de un período con los datos del entrenador. */
  findByPeriod(period: string): Promise<AdminPayrollEntity[]> {
    return prisma.payroll.findMany({
      where: { period },
      select: adminPayrollSelect,
      orderBy: [
        { trainer: { user: { lastName: 'asc' } } },
        { trainer: { user: { firstName: 'asc' } } },
      ],
    });
  }

  findById(id: string): Promise<AdminPayrollEntity | null> {
    return prisma.payroll.findUnique({
      where: { id },
      select: adminPayrollSelect,
    });
  }

  /** Crea o actualiza una nómina PENDING (nunca se llama si la nómina ya está PAID). */
  upsertPendingPayroll(
    trainerId: string,
    period: string,
    salary: SalaryResult,
  ): Promise<AdminPayrollEntity> {
    return prisma.payroll.upsert({
      where: { trainerId_period: { trainerId, period } },
      create: {
        trainerId,
        period,
        hoursWorked: salary.hoursWorked,
        studentsCount: salary.studentsCount,
        hoursAmount: salary.hoursAmount,
        studentsAmount: salary.studentsAmount,
        total: salary.total,
        status: PayrollStatus.PENDING,
      },
      update: {
        hoursWorked: salary.hoursWorked,
        studentsCount: salary.studentsCount,
        hoursAmount: salary.hoursAmount,
        studentsAmount: salary.studentsAmount,
        total: salary.total,
      },
      select: adminPayrollSelect,
    });
  }

  /**
   * Marca una nómina como PAID, crea la notificación PAYROLL_PAID al entrenador
   * y registra la auditoría en una sola transacción.
   */
  markPaid(params: {
    payroll: AdminPayrollEntity;
    actorId: string;
    paidAt: Date;
  }): Promise<AdminPayrollEntity> {
    const { payroll, actorId, paidAt } = params;
    const dedupeKey = `PAYROLL_PAID:${payroll.period}`;

    return prisma.$transaction(async (tx) => {
      const updated = await tx.payroll.update({
        where: { id: payroll.id },
        data: { status: PayrollStatus.PAID, paidAt },
        select: adminPayrollSelect,
      });

      await tx.notification.upsert({
        where: {
          userId_channel_dedupeKey: {
            userId: payroll.trainerId,
            channel: NotificationChannel.IN_APP,
            dedupeKey,
          },
        },
        update: {},
        create: {
          userId: payroll.trainerId,
          type: NotificationType.PAYROLL_PAID,
          channel: NotificationChannel.IN_APP,
          title: 'Nómina pagada',
          body: `Se registró el pago de tu nómina del período ${payroll.period} por $${payroll.total.toNumber()}.`,
          dedupeKey,
        },
      });

      await auditRepository.record(
        {
          actorId,
          action: 'PAYROLL_PAID',
          entity: 'Payroll',
          entityId: payroll.id,
          diff: {
            before: { status: payroll.status },
            after: {
              status: PayrollStatus.PAID,
              period: payroll.period,
              trainerId: payroll.trainerId,
              total: payroll.total.toNumber(),
            },
          },
        },
        tx,
      );

      return updated;
    });
  }
}

export const payrollRepository = new PayrollRepository();
