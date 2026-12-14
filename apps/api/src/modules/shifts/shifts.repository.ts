import { PayrollStatus, type Prisma } from '@prisma/client';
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

export interface NewShift {
  trainerId: string;
  checkIn: Date;
  checkOut: Date;
  durationMinutes: number;
}

/** Por qué no se pudo dar de alta un turno manual. */
export type CreateShiftFailure = 'TRAINER_NOT_FOUND' | 'PERIOD_PAID' | 'OVERLAP';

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

  /**
   * Alta manual del admin: valida contra la base y guarda el turno y su auditoría en la misma
   * transacción. Un turno abierto ocupa desde su ingreso en adelante.
   */
  createManual(shift: NewShift, audit: ShiftAudit): Promise<ShiftEntity | CreateShiftFailure> {
    const { trainerId, checkIn, checkOut } = shift;
    // El mismo mes (en UTC) con el que la nómina agrupa los turnos.
    const period = checkIn.toISOString().slice(0, 7);

    return prisma.$transaction(async (tx) => {
      const trainer = await tx.trainerProfile.findUnique({
        where: { userId: trainerId },
        select: { userId: true },
      });
      if (!trainer) return 'TRAINER_NOT_FOUND';

      const paid = await tx.payroll.findFirst({
        where: { trainerId, period, status: PayrollStatus.PAID },
        select: { id: true },
      });
      if (paid) return 'PERIOD_PAID';

      const overlapping = await tx.trainerShift.findFirst({
        where: {
          trainerId,
          checkIn: { lt: checkOut },
          OR: [{ checkOut: null }, { checkOut: { gt: checkIn } }],
        },
        select: { id: true },
      });
      if (overlapping) return 'OVERLAP';

      const created = await tx.trainerShift.create({ data: shift, select: shiftSelect });
      await auditRepository.record({ ...audit, entity: 'TrainerShift', entityId: created.id }, tx);
      return created;
    });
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
