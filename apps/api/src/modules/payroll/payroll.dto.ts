import { HttpError } from '../../lib/http-error.js';
import type { SalaryResult } from '../../lib/salary.js';
import { isUuid } from '../../lib/validators.js';

const PERIOD_REGEX = /^\d{4}-(0[1-9]|1[0-2])$/;

/** Período (YYYY-MM) del mes en curso. */
export function currentPeriod(now: Date = new Date()): string {
  return now.toISOString().slice(0, 7);
}

// ── Entrada ──

/** GET /api/trainer/salary?period=YYYY-MM (sin period = mes en curso) */
export class SalaryQueryDto {
  constructor(public readonly period: string) {}

  static fromQuery(query: Record<string, unknown>): SalaryQueryDto {
    const raw = query.period;
    if (raw === undefined || raw === '') return new SalaryQueryDto(currentPeriod());

    if (typeof raw !== 'string' || !PERIOD_REGEX.test(raw)) {
      throw HttpError.validation(['period: debe tener formato YYYY-MM (por ejemplo 2026-11)']);
    }
    if (raw > currentPeriod()) {
      throw HttpError.validation(['period: no puede ser un mes futuro']);
    }
    return new SalaryQueryDto(raw);
  }
}

// ── Lo que devuelve el repository ──

export interface TrainerRatesEntity {
  hourlyRate: { toNumber(): number };
  perStudentRate: { toNumber(): number };
}

export interface PayrollEntity {
  id: string;
  period: string;
  hoursWorked: { toNumber(): number };
  studentsCount: number;
  hoursAmount: { toNumber(): number };
  studentsAmount: { toNumber(): number };
  total: { toNumber(): number };
  status: 'PENDING' | 'PAID';
  paidAt: Date | null;
}

// ── Salida ──

/** Salario de un período calculado al momento (estimado). */
export class SalaryDto {
  constructor(
    public readonly period: string,
    public readonly hoursWorked: number,
    public readonly hourlyRate: number,
    public readonly hoursAmount: number,
    public readonly studentsCount: number,
    public readonly perStudentRate: number,
    public readonly studentsAmount: number,
    public readonly total: number,
  ) {}

  static fromResult(
    period: string,
    rates: { hourlyRate: number; perStudentRate: number },
    result: SalaryResult,
  ): SalaryDto {
    return new SalaryDto(
      period,
      result.hoursWorked,
      rates.hourlyRate,
      result.hoursAmount,
      result.studentsCount,
      rates.perStudentRate,
      result.studentsAmount,
      result.total,
    );
  }
}

/** Una nómina del histórico. */
export class PayrollDto {
  constructor(
    public readonly id: string,
    public readonly period: string,
    public readonly hoursWorked: number,
    public readonly studentsCount: number,
    public readonly hoursAmount: number,
    public readonly studentsAmount: number,
    public readonly total: number,
    public readonly status: 'PENDING' | 'PAID',
    public readonly paidAt: string | null,
  ) {}

  static fromEntity(p: PayrollEntity): PayrollDto {
    return new PayrollDto(
      p.id,
      p.period,
      p.hoursWorked.toNumber(),
      p.studentsCount,
      p.hoursAmount.toNumber(),
      p.studentsAmount.toNumber(),
      p.total.toNumber(),
      p.status,
      p.paidAt?.toISOString() ?? null,
    );
  }
}

// ── Admin (#28) ──

/** POST /api/admin/payroll/generate ({ period?: "YYYY-MM" }) */
export class GeneratePayrollDto {
  constructor(public readonly period: string) {}

  static fromBody(body: any): GeneratePayrollDto {
    const raw = body?.period;
    if (raw === undefined || raw === null || raw === '') {
      return new GeneratePayrollDto(currentPeriod());
    }
    if (typeof raw !== 'string' || !PERIOD_REGEX.test(raw)) {
      throw HttpError.validation(['period: debe tener formato YYYY-MM (por ejemplo 2026-11)']);
    }
    if (raw > currentPeriod()) {
      throw HttpError.validation(['period: no puede ser un mes futuro']);
    }
    return new GeneratePayrollDto(raw);
  }
}

/** Parámetro :id de /api/admin/payroll/:id/pay */
export class PayrollIdParamsDto {
  constructor(public readonly id: string) {}

  static fromParams(params: Record<string, unknown>): PayrollIdParamsDto {
    if (!isUuid(params.id)) throw HttpError.validation(['id: debe ser un UUID válido']);
    return new PayrollIdParamsDto(params.id);
  }
}

export interface AdminPayrollEntity extends PayrollEntity {
  trainerId: string;
  trainer: {
    user: {
      id: string;
      firstName: string;
      lastName: string;
      email: string;
    };
  };
}

export class AdminPayrollItemDto {
  constructor(
    public readonly id: string,
    public readonly period: string,
    public readonly hoursWorked: number,
    public readonly studentsCount: number,
    public readonly hoursAmount: number,
    public readonly studentsAmount: number,
    public readonly total: number,
    public readonly status: 'PENDING' | 'PAID',
    public readonly paidAt: string | null,
    public readonly trainer: {
      id: string;
      firstName: string;
      lastName: string;
      email: string;
    },
  ) {}

  static fromEntity(p: AdminPayrollEntity): AdminPayrollItemDto {
    return new AdminPayrollItemDto(
      p.id,
      p.period,
      p.hoursWorked.toNumber(),
      p.studentsCount,
      p.hoursAmount.toNumber(),
      p.studentsAmount.toNumber(),
      p.total.toNumber(),
      p.status,
      p.paidAt?.toISOString() ?? null,
      p.trainer.user,
    );
  }
}

export class GeneratePayrollResultDto {
  constructor(
    public readonly period: string,
    public readonly generatedCount: number,
    public readonly updatedCount: number,
    public readonly skippedPaidCount: number,
    public readonly items: AdminPayrollItemDto[],
  ) {}
}
