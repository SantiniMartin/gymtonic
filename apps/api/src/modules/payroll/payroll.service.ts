import { HttpError } from '../../lib/http-error.js';
import { calculateSalary } from '../../lib/salary.js';
import { PayrollDto, SalaryDto } from './payroll.dto.js';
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
}

export const payrollService = new PayrollService();
