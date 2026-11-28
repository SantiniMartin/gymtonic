import { Role, UserStatus } from '@prisma/client';
import { HttpError } from '../../lib/http-error.js';
import type { PaginatedResponseDto } from '../../lib/pagination.js';
import { hashPassword } from '../../lib/password.js';
import {
  CreateUserDto,
  ListUsersQueryDto,
  UpdateUserDto,
  UpdateUserRoleDto,
  UpdateUserStatusDto,
  UserResponseDto,
} from './users.dto.js';
import { userRepository } from './users.repository.js';

export class UserService {
  async list(query: ListUsersQueryDto): Promise<PaginatedResponseDto<UserResponseDto>> {
    const { pagination, role, status, search } = query;

    const { items, total } = await userRepository.findMany({
      role,
      status,
      search,
      skip: pagination.skip,
      take: pagination.pageSize,
    });

    return {
      items: items.map(UserResponseDto.fromEntity),
      total,
      page: pagination.page,
      pageSize: pagination.pageSize,
    };
  }

  async getById(id: string): Promise<UserResponseDto> {
    const user = await userRepository.findById(id);
    if (!user) throw HttpError.notFound('Usuario no encontrado');
    return UserResponseDto.fromEntity(user);
  }

  async create(dto: CreateUserDto, actorId: string): Promise<UserResponseDto> {
    const existing = await userRepository.findByEmail(dto.email);
    if (existing) throw HttpError.conflict('Ya existe un usuario con ese email');

    const passwordHash = await hashPassword(dto.password);
    const user = await userRepository.create(
      {
        email: dto.email,
        passwordHash,
        firstName: dto.firstName,
        lastName: dto.lastName,
        phone: dto.phone,
        role: dto.role,
      },
      actorId,
    );

    return UserResponseDto.fromEntity(user);
  }

  async update(id: string, dto: UpdateUserDto, actorId: string): Promise<UserResponseDto> {
    const current = await userRepository.findById(id);
    if (!current) throw HttpError.notFound('Usuario no encontrado');

    // El email puede quedar igual; si cambia, no puede ser el de otro usuario.
    const owner = await userRepository.findByEmail(dto.email);
    if (owner && owner.id !== id) throw HttpError.conflict('Ya existe un usuario con ese email');

    const user = await userRepository.update(
      id,
      {
        email: dto.email,
        firstName: dto.firstName,
        lastName: dto.lastName,
        phone: dto.phone,
      },
      actorId,
    );
    if (!user) throw HttpError.notFound('Usuario no encontrado');

    return UserResponseDto.fromEntity(user);
  }

  async updateStatus(
    id: string,
    dto: UpdateUserStatusDto,
    actorId: string,
  ): Promise<UserResponseDto> {
    // Un admin no puede desactivar su propia cuenta: podría quedarse sin acceso.
    if (id === actorId && dto.status === UserStatus.INACTIVE) {
      throw HttpError.forbidden('No podés desactivar tu propia cuenta');
    }

    const user = await userRepository.updateStatus(id, dto.status, actorId);
    if (!user) throw HttpError.notFound('Usuario no encontrado');

    return UserResponseDto.fromEntity(user);
  }

  async updateRole(id: string, dto: UpdateUserRoleDto, actorId: string): Promise<UserResponseDto> {
    // Quien llega acá es ADMIN, así que cambiarse el rol a otro distinto sería quitárselo.
    if (id === actorId && dto.role !== Role.ADMIN) {
      throw HttpError.forbidden('No podés quitarte tu propio rol de administrador');
    }

    const user = await userRepository.updateRole(id, dto.role, actorId);
    if (!user) throw HttpError.notFound('Usuario no encontrado');

    return UserResponseDto.fromEntity(user);
  }

  async delete(id: string, actorId: string): Promise<void> {
    // Un admin no puede eliminar su propia cuenta.
    if (id === actorId) throw HttpError.forbidden('No podés eliminar tu propia cuenta');

    const user = await userRepository.softDelete(id, actorId);
    if (!user) throw HttpError.notFound('Usuario no encontrado');
  }
}

export const userService = new UserService();
