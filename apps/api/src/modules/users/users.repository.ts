import { Prisma, Role, type User, type UserStatus } from '@prisma/client';
import { prisma } from '../../db/prisma.js';
import { auditRepository, type AuditEntry } from '../audit/audit.repository.js';
import type { TrainerProfileInput, UserWithProfiles } from './users.dto.js';

/** Datos de auditoría que manda el servicio. `entity` y `entityId` los completa el repository. */
export type UserAudit = Omit<AuditEntry, 'entity' | 'entityId'>;

/**
 * Repository de usuarios (panel del admin).
 *
 * - Todas las búsquedas excluyen a los eliminados (`deletedAt: null`), salvo `findByEmail`.
 * - Cada escritura se hace en una transacción junto con su registro de auditoría:
 *   o se guardan las dos cosas, o ninguna.
 */
export class UserRepository {
  private readonly include = {
    memberProfile: true,
    trainerProfile: { include: { availability: true } },
    _count: { select: { students: true } },
  } satisfies Prisma.UserInclude;

  /**
   * Filtro de búsqueda. Cada palabra tiene que aparecer en el nombre, el apellido o el email,
   * así "juan pérez" encuentra a Juan Pérez.
   */
  private where(filters: { role?: Role; status?: UserStatus; search?: string }) {
    const words = filters.search?.split(/\s+/).filter(Boolean) ?? [];
    return {
      deletedAt: null,
      role: filters.role,
      status: filters.status,
      AND: words.map((word) => ({
        OR: [
          { firstName: { contains: word, mode: 'insensitive' } },
          { lastName: { contains: word, mode: 'insensitive' } },
          { email: { contains: word, mode: 'insensitive' } },
        ],
      })),
    } satisfies Prisma.UserWhereInput;
  }

  // ─────────────────────────── Lecturas ───────────────────────────

  async findMany(options: {
    role?: Role;
    status?: UserStatus;
    search?: string;
    skip: number;
    take: number;
  }): Promise<{ items: UserWithProfiles[]; total: number }> {
    const where = this.where(options);
    // Las dos consultas viajan juntas: la página pedida y el total para el paginador.
    const [items, total] = await prisma.$transaction([
      prisma.user.findMany({
        where,
        include: this.include,
        orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }],
        skip: options.skip,
        take: options.take,
      }),
      prisma.user.count({ where }),
    ]);
    return { items, total };
  }

  findById(id: string): Promise<UserWithProfiles | null> {
    return prisma.user.findFirst({ where: { id, deletedAt: null }, include: this.include });
  }

  /**
   * Busca por email incluyendo eliminados: el email es único en toda la tabla,
   * así que tampoco se puede reutilizar el de un usuario borrado.
   */
  findByEmail(email: string): Promise<Pick<User, 'id'> | null> {
    return prisma.user.findUnique({ where: { email }, select: { id: true } });
  }

  // ─────────────────────────── Escrituras ───────────────────────────

  /** Crea el usuario y, en la misma transacción, el perfil que corresponde a su rol. */
  create(
    data: Pick<User, 'email' | 'passwordHash' | 'firstName' | 'lastName' | 'phone' | 'role'>,
    audit: UserAudit,
  ): Promise<UserWithProfiles> {
    return prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          ...data,
          memberProfile: data.role === Role.MEMBER ? { create: {} } : undefined,
          trainerProfile: data.role === Role.TRAINER ? { create: {} } : undefined,
        },
        include: this.include,
      });
      await auditRepository.record({ ...audit, entity: 'User', entityId: user.id }, tx);
      return user;
    });
  }

  update(
    id: string,
    data: Pick<User, 'email' | 'firstName' | 'lastName' | 'phone'>,
    audit: UserAudit,
    trainerProfile?: TrainerProfileInput,
  ): Promise<UserWithProfiles> {
    const { availability, ...fields } = trainerProfile ?? {};
    // La disponibilidad se reemplaza completa.
    const slots = availability && {
      create: { ...fields, availability: { create: availability } },
      update: { ...fields, availability: { deleteMany: {}, create: availability } },
    };

    return prisma.$transaction(async (tx) => {
      const user = await tx.user.update({
        where: { id },
        data: {
          ...data,
          trainerProfile: trainerProfile
            ? { upsert: slots ?? { create: fields, update: fields } }
            : undefined,
        },
        include: this.include,
      });
      await auditRepository.record({ ...audit, entity: 'User', entityId: id }, tx);
      return user;
    });
  }

  /**
   * Cambia el rol:
   * 1. Libera lo que dependía del rol anterior (ver `releaseRole`).
   * 2. Crea el perfil del rol nuevo si todavía no existe (si ya tuvo ese rol, se reutiliza).
   */
  changeRole(
    user: Pick<User, 'id' | 'role'>,
    newRole: Role,
    reassignStudentsTo: string | null,
    audit: UserAudit,
  ): Promise<UserWithProfiles> {
    return prisma.$transaction(async (tx) => {
      await this.releaseRole(tx, user, reassignStudentsTo);

      if (newRole === Role.MEMBER) {
        await tx.memberProfile.upsert({
          where: { userId: user.id },
          create: { userId: user.id },
          update: {},
        });
      }
      if (newRole === Role.TRAINER) {
        await tx.trainerProfile.upsert({
          where: { userId: user.id },
          create: { userId: user.id },
          update: {},
        });
      }

      const updated = await tx.user.update({
        where: { id: user.id },
        data: { role: newRole },
        include: this.include,
      });
      await auditRepository.record({ ...audit, entity: 'User', entityId: user.id }, tx);
      return updated;
    });
  }

  /** Con `release`, además transfiere los alumnos del entrenador que se desactiva. */
  changeStatus(
    id: string,
    status: UserStatus,
    audit: UserAudit,
    release?: { user: Pick<User, 'id' | 'role'>; reassignTo: string },
  ): Promise<UserWithProfiles> {
    return prisma.$transaction(async (tx) => {
      if (release) await this.releaseRole(tx, release.user, release.reassignTo);
      const user = await tx.user.update({ where: { id }, data: { status }, include: this.include });
      await auditRepository.record({ ...audit, entity: 'User', entityId: id }, tx);
      return user;
    });
  }

  /**
   * Baja lógica: marca `deletedAt` (no borra la fila, así se conserva el historial
   * de pagos, rutinas y accesos) y libera lo que dependía de su rol.
   */
  async softDelete(
    user: Pick<User, 'id' | 'role'>,
    audit: UserAudit,
    reassignStudentsTo: string | null = null,
  ): Promise<void> {
    await prisma.$transaction(async (tx) => {
      await this.releaseRole(tx, user, reassignStudentsTo);
      await tx.user.update({ where: { id: user.id }, data: { deletedAt: new Date() } });
      await auditRepository.record({ ...audit, entity: 'User', entityId: user.id }, tx);
    });
  }

  /**
   * Desvincula al usuario de lo que dependía de su rol actual:
   * - Entrenador: sus alumnos pasan a `reassignTo` (o quedan sin entrenador) y sus rutinas
   *   activas se desactivan (las armó él; el nuevo entrenador hará las suyas).
   * - Alumno: deja de estar asignado a su entrenador.
   * Los perfiles no se borran: guardan historial (rutinas, cuotas, nómina).
   */
  private async releaseRole(
    tx: Prisma.TransactionClient,
    user: Pick<User, 'id' | 'role'>,
    reassignTo: string | null,
  ): Promise<void> {
    if (user.role === Role.TRAINER) {
      await tx.memberProfile.updateMany({
        where: { trainerId: user.id },
        data: { trainerId: reassignTo },
      });
      await tx.routine.updateMany({
        where: { trainerId: user.id, active: true },
        data: { active: false },
      });
    }
    if (user.role === Role.MEMBER) {
      await tx.memberProfile.updateMany({ where: { userId: user.id }, data: { trainerId: null } });
    }
  }
}

export const userRepository = new UserRepository();
