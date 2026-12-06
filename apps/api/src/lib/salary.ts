export interface SalaryInput {
  /** Minutos trabajados en el período (suma de durationMinutes de los turnos cerrados). */
  workedMinutes: number;
  hourlyRate: number;
  perStudentRate: number;
  /** Alumnos activos del período (ver regla en el módulo de nómina). */
  activeStudents: number;
}

export interface SalaryResult {
  hoursWorked: number;
  studentsCount: number;
  hoursAmount: number;
  studentsAmount: number;
  total: number;
}

const round2 = (n: number): number => Math.round((n + Number.EPSILON) * 100) / 100;

/**
 * Salario = horas × tarifa por hora + alumnos activos × tarifa por alumno.
 * Los campos del resultado coinciden con los de la tabla Payroll.
 */
export function calculateSalary(input: SalaryInput): SalaryResult {
  const { workedMinutes, hourlyRate, perStudentRate, activeStudents } = input;

  for (const [name, value] of Object.entries(input)) {
    if (!Number.isFinite(value) || value < 0) {
      throw new RangeError(`${name} debe ser un número mayor o igual a 0`);
    }
  }
  if (!Number.isInteger(activeStudents)) {
    throw new RangeError('activeStudents debe ser un entero');
  }

  const hoursWorked = round2(workedMinutes / 60);
  const hoursAmount = round2(hoursWorked * hourlyRate);
  const studentsAmount = round2(activeStudents * perStudentRate);

  return {
    hoursWorked,
    studentsCount: activeStudents,
    hoursAmount,
    studentsAmount,
    total: round2(hoursAmount + studentsAmount),
  };
}
