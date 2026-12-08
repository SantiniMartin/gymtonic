import { NotificationType, PayrollStatus } from '@prisma/client';
import { HttpError } from '../../lib/http-error.js';
import { calculateSalary } from '../../lib/salary.js';
import { auditRepository } from '../audit/audit.repository.js';
import { notificationService } from '../notifications/notifications.service.js';
import {
  AdminPayrollItemDto,
  GeneratePayrollResultDto,
  PayrollDto,
  SalaryDto,
} from './payroll.dto.js';
import { payrollRepository } from './payroll.repository.js';

export class PayrollService {
  /** Salario estimado del entrenador en el período, calculado al momento. */
  async getSalary(trainerId: string, period: string): Promise<SalaryDto> {
    const rates = await payrollRepository.findRates(trainerId);
    if (!rates) throw HttpError.notFound('Entrenador no encontrado');

    const [workedMinutes, activeStudents] = await Promise.all([
      payrollRepository.sumWorkedMinutes(trainerId, period),
      payrollRepository.countActiveStudents(trainerId, period),
    ]);

    const hourlyRate = rates.hourlyRate.toNumber();
    const perStudentRate = rates.perStudentRate.toNumber();

    const result = calculateSalary({ workedMinutes, hourlyRate, perStudentRate, activeStudents });
    return SalaryDto.fromResult(period, { hourlyRate, perStudentRate }, result);
  }

  /** Histórico de nóminas del entrenador. */
  async listPayrolls(trainerId: string): Promise<PayrollDto[]> {
    const payrolls = await payrollRepository.findPayrolls(trainerId);
    return payrolls.map(PayrollDto.fromEntity);
  }

  // ────────────────────────── Admin (#28) ──────────────────────────

  /** Listado de nóminas de todos los entrenadores para un período. */
  async listAdminPayrolls(period: string): Promise<AdminPayrollItemDto[]> {
    const payrolls = await payrollRepository.findByPeriod(period);
    return payrolls.map(AdminPayrollItemDto.fromEntity);
  }

  /**
   * Genera (o actualiza si sigue PENDING) la nómina del período para cada entrenador activo.
   * Las nóminas ya pagadas (`PAID`) nunca se recalculan.
   */
  async generateForPeriod(actorId: string, period: string): Promise<GeneratePayrollResultDto> {
    const [trainers, existing] = await Promise.all([
      payrollRepository.findActiveTrainersWithRates(),
      payrollRepository.findByPeriod(period),
    ]);

    const existingByTrainer = new Map(existing.map((p) => [p.trainerId, p]));

    let generatedCount = 0;
    let updatedCount = 0;
    let skippedPaidCount = 0;

    for (const trainer of trainers) {
      const current = existingByTrainer.get(trainer.userId);
      if (current && current.status === PayrollStatus.PAID) {
        skippedPaidCount += 1;
        continue;
      }

      const [workedMinutes, activeStudents] = await Promise.all([
        payrollRepository.sumWorkedMinutes(trainer.userId, period),
        payrollRepository.countActiveStudents(trainer.userId, period),
      ]);

      const salary = calculateSalary({
        workedMinutes,
        hourlyRate: trainer.hourlyRate.toNumber(),
        perStudentRate: trainer.perStudentRate.toNumber(),
        activeStudents,
      });

      await payrollRepository.upsertPendingPayroll(trainer.userId, period, salary);
      if (current) updatedCount += 1;
      else generatedCount += 1;
    }

    await auditRepository.create({
      actorId,
      action: 'PAYROLL_GENERATED',
      entity: 'Payroll',
      diff: { period, generatedCount, updatedCount, skippedPaidCount },
    });

    const items = await payrollRepository.findByPeriod(period);
    return new GeneratePayrollResultDto(
      period,
      generatedCount,
      updatedCount,
      skippedPaidCount,
      items.map(AdminPayrollItemDto.fromEntity),
    );
  }

  /** Marca una nómina como pagada, notifica al entrenador y audita. Pagar dos veces → 409. */
  async payPayroll(
    actorId: string,
    id: string,
    now: Date = new Date(),
  ): Promise<AdminPayrollItemDto> {
    const payroll = await payrollRepository.findById(id);
    if (!payroll) throw HttpError.notFound('Nómina no encontrada');
    if (payroll.status === PayrollStatus.PAID) {
      throw HttpError.conflict('La nómina ya fue pagada');
    }

    const updated = await payrollRepository.markPaid({ payroll, actorId, paidAt: now });

    await notificationService.sendPush({
      userId: updated.trainerId,
      type: NotificationType.PAYROLL_PAID,
      title: 'Nómina pagada',
      body: `Se registró el pago de tu nómina del período ${updated.period} por $${updated.total.toNumber()}.`,
      dedupeKey: `PAYROLL_PAID:${updated.period}`,
      url: '/trainer/salary',
    });

    return AdminPayrollItemDto.fromEntity(updated);
  }
}

export const payrollService = new PayrollService();
