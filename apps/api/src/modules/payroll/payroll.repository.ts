import { InvoiceStatus } from '@prisma/client';
import { BUSINESS_RULES } from '../../config/business-rules.js';
import { prisma } from '../../db/prisma.js';
import type { PayrollEntity, TrainerRatesEntity } from './payroll.dto.js';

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
}

export const payrollRepository = new PayrollRepository();
