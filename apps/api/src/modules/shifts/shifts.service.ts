import { diffFields, isEmptyDiff } from '../../lib/diff.js';
import { HttpError } from '../../lib/http-error.js';
import { shiftDurationMinutes } from '../../lib/shift-duration.js';
import { ShiftDto, type ListShiftsQueryDto, type UpdateShiftDto } from './shifts.dto.js';
import { shiftRepository } from './shifts.repository.js';

/** Campos del turno que se comparan para la auditoría. */
const AUDITED_FIELDS = ['checkIn', 'checkOut', 'durationMinutes'] as const;

/** Reglas de negocio del registro de turnos de los entrenadores. */
export class ShiftService {
  /** Marca el ingreso del entrenador. 409 si ya tiene un turno abierto. */
  async checkIn(trainerId: string): Promise<ShiftDto> {
    const shift = await shiftRepository.openShift(trainerId);
    if (!shift) {
      throw HttpError.conflict(
        'Ya tenés un turno abierto: marcá el egreso antes de un nuevo ingreso',
      );
    }
    return ShiftDto.fromEntity(shift);
  }

  /** Marca el egreso y calcula la duración. 409 si no hay un turno abierto. */
  async checkOut(trainerId: string): Promise<ShiftDto> {
    const shift = await shiftRepository.closeShift(trainerId);
    if (!shift) throw HttpError.conflict('No tenés un turno abierto para cerrar');
    return ShiftDto.fromEntity(shift);
  }

  /** Turnos del entrenador, opcionalmente filtrados por rango de fechas de ingreso. */
  async list(trainerId: string, query: ListShiftsQueryDto): Promise<ShiftDto[]> {
    const shifts = await shiftRepository.findShifts({
      trainerId,
      from: query.from,
      to: query.to,
    });
    return shifts.map(ShiftDto.fromEntity);
  }

  /**
   * Corrección de un turno por el admin (por ejemplo, un olvido de egreso).
   * `actorId` es el admin: queda en la auditoría junto con lo que cambió.
   */
  async correct(actorId: string, id: string, dto: UpdateShiftDto): Promise<ShiftDto> {
    const shift = await shiftRepository.findById(id);
    if (!shift) throw HttpError.notFound('Turno no encontrado');

    const checkIn = dto.checkIn ?? shift.checkIn;
    const checkOut = dto.checkOut ?? shift.checkOut;

    if (checkOut && checkOut < checkIn) {
      throw HttpError.validation(['checkOut: no puede ser anterior a checkIn']);
    }

    const durationMinutes = checkOut ? shiftDurationMinutes(checkIn, checkOut) : null;

    // Las fechas se comparan como texto ISO: dos Date iguales son objetos distintos.
    const before = {
      checkIn: shift.checkIn.toISOString(),
      checkOut: shift.checkOut?.toISOString() ?? null,
      durationMinutes: shift.durationMinutes,
    };
    const after = {
      checkIn: checkIn.toISOString(),
      checkOut: checkOut?.toISOString() ?? null,
      durationMinutes,
    };

    const diff = diffFields(before, after, AUDITED_FIELDS);
    // Si no cambió nada, no se escribe en la base ni se audita.
    if (isEmptyDiff(diff)) return ShiftDto.fromEntity(shift);

    const updated = await shiftRepository.update(
      id,
      { checkIn, checkOut, durationMinutes },
      {
        actorId,
        action: 'SHIFT_CORRECTED',
        diff: {
          trainerId: shift.trainerId,
          before: diff.before,
          after: diff.after,
          ...(dto.note && { note: dto.note }),
        },
      },
    );
    return ShiftDto.fromEntity(updated);
  }
}

export const shiftService = new ShiftService();
