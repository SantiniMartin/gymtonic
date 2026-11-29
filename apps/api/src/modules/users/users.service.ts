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
  UpdateUserDto,
  UserResponseDto,
  type UserWithProfiles,
} from './users.dto.js';
import { userRepository } from './users.repository.js';

/** Campos que se pueden editar con PUT (y que se comparan para la auditoría). */
const EDITABLE_FIELDS = ['email', 'firstName', 'lastName', 'phone'] as const;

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

    const diff = diffFields(user, dto, EDITABLE_FIELDS);
    // Si no cambió nada, no se escribe en la base ni se audita.
    if (isEmptyDiff(diff)) return UserResponseDto.fromEntity(user);

    if (dto.email !== user.email) await this.assertEmailAvailable(dto.email);

    const updated = await userRepository.update(id, dto, {
      actorId,
      action: 'USER_UPDATED',
      diff: { before: diff.before, after: diff.after },
    });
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

    const updated = await userRepository.changeStatus(id, dto.status, {
      actorId,
      action: 'USER_STATUS_CHANGED',
      diff: { before: { status: user.status }, after: { status: dto.status } },
    });
    return UserResponseDto.fromEntity(updated);
  }

  async remove(actorId: string, id: string): Promise<void> {
    if (actorId === id) throw HttpError.forbidden('No podés eliminar tu propio usuario');

    const user = await this.findOrFail(id);
    await userRepository.softDelete(user, {
      actorId,
      action: 'USER_DELETED',
      diff: { before: { email: user.email, role: user.role, status: user.status } },
    });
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
