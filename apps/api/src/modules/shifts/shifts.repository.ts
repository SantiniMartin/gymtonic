import type { Prisma } from '@prisma/client';
import { prisma } from '../../db/prisma.js';
import { shiftDurationMinutes } from '../../lib/shift-duration.js';
import { auditRepository, type AuditEntry } from '../audit/audit.repository.js';
import type { ShiftEntity } from './shifts.dto.js';

/** Datos de auditoría que manda el servicio. `entity` y `entityId` los completa el repository. */
export type ShiftAudit = Omit<AuditEntry, 'entity' | 'entityId'>;

export interface FindShiftsParams {
  trainerId: string;
  from?: Date;
  to?: Date;
}

export interface ShiftChanges {
  checkIn: Date;
  checkOut: Date | null;
  durationMinutes: number | null;
}

const shiftSelect = {
  id: true,
  trainerId: true,
  checkIn: true,
  checkOut: true,
  durationMinutes: true,
} satisfies Prisma.TrainerShiftSelect;

export class ShiftRepository {
  /** Abre un turno ahora. Devuelve null si el entrenador ya tiene uno abierto. */
  openShift(trainerId: string): Promise<ShiftEntity | null> {
    return prisma.$transaction(async (tx) => {
      const open = await tx.trainerShift.findFirst({
        where: { trainerId, checkOut: null },
        select: { id: true },
      });
      if (open) return null;

      return tx.trainerShift.create({ data: { trainerId }, select: shiftSelect });
    });
  }

  /** Cierra el turno abierto ahora y calcula su duración. Devuelve null si no hay ninguno. */
  closeShift(trainerId: string): Promise<ShiftEntity | null> {
    return prisma.$transaction(async (tx) => {
      const open = await tx.trainerShift.findFirst({
        where: { trainerId, checkOut: null },
        select: shiftSelect,
      });
      if (!open) return null;

      // Nunca antes del ingreso, aunque los relojes difieran por unos milisegundos.
      const checkOut = new Date(Math.max(Date.now(), open.checkIn.getTime()));
      return tx.trainerShift.update({
        where: { id: open.id },
        data: { checkOut, durationMinutes: shiftDurationMinutes(open.checkIn, checkOut) },
        select: shiftSelect,
      });
    });
  }

  /** Turnos del entrenador (del más reciente al más antiguo), filtrados por fecha de ingreso. */
  findShifts(params: FindShiftsParams): Promise<ShiftEntity[]> {
    const { trainerId, from, to } = params;

    return prisma.trainerShift.findMany({
      where: {
        trainerId,
        ...((from || to) && {
          checkIn: { ...(from && { gte: from }), ...(to && { lte: to }) },
        }),
      },
      orderBy: { checkIn: 'desc' },
      select: shiftSelect,
    });
  }

  findById(id: string): Promise<ShiftEntity | null> {
    return prisma.trainerShift.findUnique({ where: { id }, select: shiftSelect });
  }

  /** Corrección del admin: guarda el cambio y su auditoría en la misma transacción. */
  update(id: string, changes: ShiftChanges, audit: ShiftAudit): Promise<ShiftEntity> {
    return prisma.$transaction(async (tx) => {
      const shift = await tx.trainerShift.update({
        where: { id },
        data: changes,
        select: shiftSelect,
      });
      await auditRepository.record({ ...audit, entity: 'TrainerShift', entityId: id }, tx);
      return shift;
    });
  }
}

export const shiftRepository = new ShiftRepository();
