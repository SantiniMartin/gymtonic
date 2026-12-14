import { Role, UserStatus } from '@prisma/client';
import { diffFields, isEmptyDiff } from '../../lib/diff.js';
import { HttpError } from '../../lib/http-error.js';
import type { PaginatedResponseDto } from '../../lib/pagination.js';
import { hashPassword } from '../../lib/password.js';
import {
  ChangeRoleDto,
  ChangeStatusDto,
  CreateUserDto,
  ListUsersQueryDto,
  sortSlots,
  UpdateUserDto,
  UserResponseDto,
  type AvailabilitySlot,
  type TrainerProfileInput,
  type UserWithProfiles,
} from './users.dto.js';
import { userRepository } from './users.repository.js';

/** Campos que se pueden editar con PUT (y que se comparan para la auditoría). */
const EDITABLE_FIELDS = ['email', 'firstName', 'lastName', 'phone'] as const;

/** Cambios reales en el perfil de entrenador (las tarifas llegan de la base como Decimal). */
function diffTrainerProfile(user: UserWithProfiles, input: TrainerProfileInput) {
  const profile = user.trainerProfile;
  const current: Required<TrainerProfileInput> = {
    availability: sortSlots(profile?.availability ?? []),
    hourlyRate: Number(profile?.hourlyRate ?? 0),
    perStudentRate: Number(profile?.perStudentRate ?? 0),
    specialty: profile?.specialty ?? null,
    bio: profile?.bio ?? null,
  };
  type Value = string | number | null | AvailabilitySlot[];
  const before: Record<string, Value> = {};
  const after: Record<string, Value> = {};
  for (const [field, value] of Object.entries(input) as [keyof TrainerProfileInput, never][]) {
    // Las franjas son una lista: se comparan por contenido (ambas llegan ordenadas).
    if (JSON.stringify(current[field]) === JSON.stringify(value)) continue;
    before[field] = current[field];
    after[field] = value;
  }
  return Object.keys(after).length > 0 ? { before, after } : null;
}

/**
 * Reglas de negocio del ABM de usuarios (solo para ADMIN).
 * `actorId` es el admin que hace la acción: se usa para la auditoría y para
 * impedir que se cambie su propio rol, se desactive o se elimine.
 *
 * Como ningún admin puede quitarse el rol a sí mismo, siempre queda al menos uno.
 */
export class UserService {
  async list(query: ListUsersQueryDto): Promise<PaginatedResponseDto<UserResponseDto>> {
    const { items, total } = await userRepository.findMany({
      role: query.role,
      status: query.status,
      search: query.search,
      skip: query.pagination.skip,
      take: query.pagination.pageSize,
    });

    return {
      items: items.map(UserResponseDto.fromEntity),
      total,
      page: query.pagination.page,
      pageSize: query.pagination.pageSize,
    };
  }

  async getById(id: string): Promise<UserResponseDto> {
    return UserResponseDto.fromEntity(await this.findOrFail(id));
  }

  async create(actorId: string, dto: CreateUserDto): Promise<UserResponseDto> {
    await this.assertEmailAvailable(dto.email);

    const { password, ...data } = dto;
    const user = await userRepository.create(
      { ...data, passwordHash: await hashPassword(password) },
      // En la auditoría se guarda todo menos la contraseña.
      { actorId, action: 'USER_CREATED', diff: { after: data } },
    );
    return UserResponseDto.fromEntity(user);
  }

  async update(actorId: string, id: string, dto: UpdateUserDto): Promise<UserResponseDto> {
    const user = await this.findOrFail(id);

    const { trainerProfile, ...personal } = dto;
    if (trainerProfile && user.role !== Role.TRAINER) {
      throw HttpError.badRequest('trainerProfile solo aplica si el usuario es entrenador');
    }

    const diff = diffFields(user, personal, EDITABLE_FIELDS);
    const trainerDiff = trainerProfile ? diffTrainerProfile(user, trainerProfile) : null;
    // Si no cambió nada, no se escribe en la base ni se audita.
    if (isEmptyDiff(diff) && !trainerDiff) return UserResponseDto.fromEntity(user);

    if (dto.email !== user.email) await this.assertEmailAvailable(dto.email);

    const updated = await userRepository.update(
      id,
      personal,
      {
        actorId,
        action: 'USER_UPDATED',
        diff: {
          before: { ...diff.before, ...trainerDiff?.before },
          after: { ...diff.after, ...trainerDiff?.after },
        },
      },
      trainerDiff ? trainerProfile : undefined,
    );
    return UserResponseDto.fromEntity(updated);
  }

  async changeRole(actorId: string, id: string, dto: ChangeRoleDto): Promise<UserResponseDto> {
    if (actorId === id) throw HttpError.forbidden('No podés cambiar tu propio rol');

    const user = await this.findOrFail(id);
    if (user.role === dto.role) throw HttpError.conflict(`El usuario ya tiene el rol ${dto.role}`);
    if (dto.reassignStudentsTo) await this.assertCanReceiveStudents(user, dto.reassignStudentsTo);

    // Si deja de ser entrenador, dejamos registrado cuántos alumnos se movieron y a quién.
    const releasedStudents =
      user.role === Role.TRAINER
        ? { studentsCount: user._count.students, reassignedTo: dto.reassignStudentsTo }
        : undefined;

    const updated = await userRepository.changeRole(user, dto.role, dto.reassignStudentsTo, {
      actorId,
      action: 'USER_ROLE_CHANGED',
      diff: { before: { role: user.role }, after: { role: dto.role }, releasedStudents },
    });
    return UserResponseDto.fromEntity(updated);
  }

  async changeStatus(actorId: string, id: string, dto: ChangeStatusDto): Promise<UserResponseDto> {
    if (actorId === id) throw HttpError.forbidden('No podés cambiar tu propio estado');

    const user = await this.findOrFail(id);
    if (user.status === dto.status) {
      throw HttpError.conflict(
        `El usuario ya está ${dto.status === UserStatus.ACTIVE ? 'activo' : 'inactivo'}`,
      );
    }

    if (dto.reassignStudentsTo) {
      if (dto.status !== UserStatus.INACTIVE) {
        throw HttpError.badRequest('reassignStudentsTo solo aplica al desactivar');
      }
      await this.assertCanReceiveStudents(user, dto.reassignStudentsTo);
    }

    const updated = await userRepository.changeStatus(
      id,
      dto.status,
      {
        actorId,
        action: 'USER_STATUS_CHANGED',
        diff: {
          before: { status: user.status },
          after: { status: dto.status },
          releasedStudents: dto.reassignStudentsTo
            ? { studentsCount: user._count.students, reassignedTo: dto.reassignStudentsTo }
            : undefined,
        },
      },
      dto.reassignStudentsTo ? { user, reassignTo: dto.reassignStudentsTo } : undefined,
    );
    return UserResponseDto.fromEntity(updated);
  }

  async remove(
    actorId: string,
    id: string,
    reassignStudentsTo: string | null = null,
  ): Promise<void> {
    if (actorId === id) throw HttpError.forbidden('No podés eliminar tu propio usuario');

    const user = await this.findOrFail(id);
    if (reassignStudentsTo) await this.assertCanReceiveStudents(user, reassignStudentsTo);

    await userRepository.softDelete(
      user,
      {
        actorId,
        action: 'USER_DELETED',
        diff: {
          before: { email: user.email, role: user.role, status: user.status },
          releasedStudents: reassignStudentsTo
            ? { studentsCount: user._count.students, reassignedTo: reassignStudentsTo }
            : undefined,
        },
      },
      reassignStudentsTo,
    );
  }

  // ─────────────────────────── Helpers ───────────────────────────

  private async findOrFail(id: string): Promise<UserWithProfiles> {
    const user = await userRepository.findById(id);
    if (!user) throw HttpError.notFound('Usuario no encontrado');
    return user;
  }

  /**
   * Revisa antes de escribir para dar un mensaje claro. Si dos requests llegan a la vez,
   * la restricción única de la base igual responde 409 (lo maneja el errorHandler).
   */
  private async assertEmailAvailable(email: string): Promise<void> {
    if (await userRepository.findByEmail(email)) {
      throw HttpError.conflict('Ya existe un usuario con ese email');
    }
  }

  /** Los alumnos solo se pueden pasar a otro entrenador activo, y solo si el usuario es entrenador. */
  private async assertCanReceiveStudents(user: UserWithProfiles, targetId: string): Promise<void> {
    if (user.role !== Role.TRAINER) {
      throw HttpError.badRequest('reassignStudentsTo solo aplica si el usuario es entrenador');
    }
    if (targetId === user.id) {
      throw HttpError.badRequest('reassignStudentsTo: no puede ser el mismo usuario');
    }
    const target = await userRepository.findById(targetId);
    if (!target || target.role !== Role.TRAINER || target.status !== UserStatus.ACTIVE) {
      throw HttpError.badRequest('reassignStudentsTo: debe ser un entrenador activo');
    }
  }
}

export const userService = new UserService();
