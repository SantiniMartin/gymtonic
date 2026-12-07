import { describe, expect, it } from 'vitest';
import { isTrainerCompatible } from '../../../../src/modules/trainers/trainers.compatibility.js';

const lunesManana = { dayOfWeek: 1, startTime: '07:00', endTime: '13:00' };
const miercolesTarde = { dayOfWeek: 3, startTime: '15:00', endTime: '21:00' };

describe('isTrainerCompatible', () => {
  it('es compatible si la disponibilidad cubre el horario del alumno', () => {
    const alumno = [{ dayOfWeek: 1, startTime: '08:00', endTime: '09:00' }];
    expect(isTrainerCompatible([lunesManana], alumno)).toBe(true);
  });

  it('acepta un horario que coincide justo con los bordes de la franja', () => {
    expect(isTrainerCompatible([lunesManana], [lunesManana])).toBe(true);
  });

  it('no es compatible si el horario del alumno se sale de la franja', () => {
    const alumno = [{ dayOfWeek: 1, startTime: '12:00', endTime: '14:00' }];
    expect(isTrainerCompatible([lunesManana], alumno)).toBe(false);
  });

  it('no es compatible si el día es distinto', () => {
    const alumno = [{ dayOfWeek: 2, startTime: '08:00', endTime: '09:00' }];
    expect(isTrainerCompatible([lunesManana], alumno)).toBe(false);
  });

  it('exige cubrir todos los horarios del alumno', () => {
    const alumno = [
      { dayOfWeek: 1, startTime: '08:00', endTime: '09:00' },
      { dayOfWeek: 3, startTime: '16:00', endTime: '17:00' },
    ];
    expect(isTrainerCompatible([lunesManana], alumno)).toBe(false);
    expect(isTrainerCompatible([lunesManana, miercolesTarde], alumno)).toBe(true);
  });

  it('si el alumno no tiene horarios, cualquier entrenador es compatible', () => {
    expect(isTrainerCompatible([], [])).toBe(true);
  });

  it('un entrenador sin disponibilidad no es compatible con un alumno con horarios', () => {
    const alumno = [{ dayOfWeek: 1, startTime: '08:00', endTime: '09:00' }];
    expect(isTrainerCompatible([], alumno)).toBe(false);
  });
});
