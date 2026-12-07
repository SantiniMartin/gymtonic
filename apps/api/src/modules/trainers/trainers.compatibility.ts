/** Franja horaria de un día de la semana (horas en formato HH:mm). */
export interface TimeSlot {
  dayOfWeek: number;
  startTime: string;
  endTime: string;
}

/**
 * Un entrenador es compatible si, para CADA horario del alumno, tiene una franja de
 * disponibilidad del mismo día que lo cubre completo.
 * Si el alumno no cargó horarios, no hay nada que comparar y el entrenador es compatible.
 * Las horas "HH:mm" se pueden comparar como texto porque siempre tienen dos dígitos.
 */
export function isTrainerCompatible(availability: TimeSlot[], schedules: TimeSlot[]): boolean {
  return schedules.every((schedule) =>
    availability.some(
      (slot) =>
        slot.dayOfWeek === schedule.dayOfWeek &&
        slot.startTime <= schedule.startTime &&
        slot.endTime >= schedule.endTime,
    ),
  );
}
