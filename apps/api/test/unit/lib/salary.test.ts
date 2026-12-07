import { describe, expect, it } from 'vitest';
import { calculateSalary } from '../../../src/lib/salary.js';

describe('calculateSalary', () => {
  it('coincide con los turnos del seed de Laura (40 h y 2 alumnos activos)', () => {
    expect(
      calculateSalary({
        workedMinutes: 2400,
        hourlyRate: 8000,
        perStudentRate: 3000,
        activeStudents: 2,
      }),
    ).toEqual({
      hoursWorked: 40,
      studentsCount: 2,
      hoursAmount: 320000,
      studentsAmount: 6000,
      total: 326000,
    });
  });

  it('coincide con los turnos del seed de Diego (40 h y 0 alumnos activos)', () => {
    expect(
      calculateSalary({
        workedMinutes: 2400,
        hourlyRate: 7500,
        perStudentRate: 2500,
        activeStudents: 0,
      }),
    ).toEqual({
      hoursWorked: 40,
      studentsCount: 0,
      hoursAmount: 300000,
      studentsAmount: 0,
      total: 300000,
    });
  });

  it('devuelve todo en cero si no hay horas ni alumnos', () => {
    const result = calculateSalary({
      workedMinutes: 0,
      hourlyRate: 8000,
      perStudentRate: 3000,
      activeStudents: 0,
    });
    expect(result.total).toBe(0);
    expect(result.hoursWorked).toBe(0);
  });

  it('convierte minutos a horas con decimales (90 min = 1,5 h)', () => {
    const result = calculateSalary({
      workedMinutes: 90,
      hourlyRate: 8000,
      perStudentRate: 0,
      activeStudents: 0,
    });
    expect(result.hoursWorked).toBe(1.5);
    expect(result.hoursAmount).toBe(12000);
  });

  it('redondea las horas a 2 decimales y calcula el monto con las horas redondeadas', () => {
    const result = calculateSalary({
      workedMinutes: 100,
      hourlyRate: 8000,
      perStudentRate: 0,
      activeStudents: 0,
    });
    expect(result.hoursWorked).toBe(1.67);
    expect(result.hoursAmount).toBe(13360);
  });

  it('rechaza valores negativos', () => {
    expect(() =>
      calculateSalary({
        workedMinutes: -1,
        hourlyRate: 8000,
        perStudentRate: 3000,
        activeStudents: 1,
      }),
    ).toThrow(RangeError);
  });

  it('rechaza valores que no son números', () => {
    expect(() =>
      calculateSalary({
        workedMinutes: Number.NaN,
        hourlyRate: 8000,
        perStudentRate: 3000,
        activeStudents: 1,
      }),
    ).toThrow(RangeError);
  });

  it('rechaza una cantidad de alumnos que no es entera', () => {
    expect(() =>
      calculateSalary({
        workedMinutes: 60,
        hourlyRate: 8000,
        perStudentRate: 3000,
        activeStudents: 1.5,
      }),
    ).toThrow(RangeError);
  });
});
