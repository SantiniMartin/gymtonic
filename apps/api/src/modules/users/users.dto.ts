import { type Prisma, Role, UserStatus } from '@prisma/client';
import { AUTH_CONFIG } from '../../config/auth.js';
import { HttpError } from '../../lib/http-error.js';
import { PaginationDto } from '../../lib/pagination.js';
import { isEmail, isNonEmptyString, isOneOf, isUuid } from '../../lib/validators.js';
import { collectScheduleErrors } from '../schedules/schedules.dto.js';

const ROLES = Object.values(Role);
const STATUSES = Object.values(UserStatus);
const NAME_MAX_LENGTH = 100;
const PHONE_MAX_LENGTH = 30;
const SPECIALTY_MAX_LENGTH = 100;
const BIO_MAX_LENGTH = 1000;
/** Tope de las columnas Decimal(12, 2). */
const RATE_MAX = 9_999_999_999.99;
const MAX_SLOTS = 28;

// ───────────────────────── Validaciones compartidas ─────────────────────────

/** Datos personales editables: los usan el alta (POST) y la edición (PUT). */
interface PersonalData {
  email: string;
  firstName: string;
  lastName: string;
  phone: string | null;
}

/**
 * Valida los datos personales del body y los devuelve normalizados.
 * Los errores se agregan a `errors`; el DTO que la llama decide si lanza el 400.
 */
function parsePersonalData(body: any, errors: string[]): PersonalData {
  if (!isEmail(body?.email)) errors.push('email: debe ser un email válido');

  for (const field of ['firstName', 'lastName'] as const) {
    if (!isNonEmptyString(body?.[field])) {
      errors.push(`${field}: es obligatorio`);
    } else if (body[field].trim().length > NAME_MAX_LENGTH) {
      errors.push(`${field}: no puede superar ${NAME_MAX_LENGTH} caracteres`);
    }
  }

  // phone es opcional: puede no venir, venir null (borrarlo) o ser un texto.
  const phone: unknown = body?.phone;
  if (phone !== undefined && phone !== null) {
    if (typeof phone !== 'string' || phone.trim().length > PHONE_MAX_LENGTH) {
      errors.push(`phone: debe ser un texto de hasta ${PHONE_MAX_LENGTH} caracteres`);
    }
  }

  return {
    email: String(body?.email ?? '')
      .trim()
      .toLowerCase(),
    firstName: String(body?.firstName ?? '').trim(),
    lastName: String(body?.lastName ?? '').trim(),
    phone: typeof phone === 'string' && phone.trim() !== '' ? phone.trim() : null,
  };
}

/** Parámetros de liquidación y sala de un entrenador. Solo se cambian los que vienen. */
export interface TrainerProfileInput {
  hourlyRate?: number;
  perStudentRate?: number;
  specialty?: string | null;
  bio?: string | null;
  /** Disponibilidad en sala. Si viene, reemplaza a la anterior; `[]` la borra. */
  availability?: AvailabilitySlot[];
}

// Es un `type` y no una `interface` para que se pueda guardar como JSON en la auditoría.
export type AvailabilitySlot = {
  /** 0 = domingo ... 6 = sábado */
  dayOfWeek: number;
  /** HH:mm */
  startTime: string;
  endTime: string;
};

export const sortSlots = (slots: readonly AvailabilitySlot[]): AvailabilitySlot[] =>
  slots
    .map(({ dayOfWeek, startTime, endTime }) => ({ dayOfWeek, startTime, endTime }))
    .sort((a, b) => a.dayOfWeek - b.dayOfWeek || a.startTime.localeCompare(b.startTime));

/**
 * Valida las franjas. Las del mismo día no pueden superponerse ni tocarse: la compatibilidad
 * exige que UNA franja cubra el horario del alumno, así que dos contiguas van como una sola.
 */
function parseAvailability(raw: unknown, errors: string[]): AvailabilitySlot[] | undefined {
  const field = 'trainerProfile.availability';
  if (raw === undefined) return undefined;
  if (!Array.isArray(raw) || raw.length > MAX_SLOTS) {
    errors.push(`${field}: debe ser una lista de hasta ${MAX_SLOTS} franjas`);
    return undefined;
  }
  const slotErrors = raw.flatMap((slot, i) => collectScheduleErrors(slot, `${field}[${i}].`));
  if (slotErrors.length > 0) {
    errors.push(...slotErrors);
    return undefined;
  }
  const slots = sortSlots(raw as AvailabilitySlot[]);
  const joined = slots.some((slot, i) => {
    const previous = slots[i - 1];
    return previous?.dayOfWeek === slot.dayOfWeek && slot.startTime <= previous.endTime;
  });
  if (joined) {
    errors.push(`${field}: hay franjas del mismo día superpuestas o contiguas; unilas en una sola`);
    return undefined;
  }
  return slots;
}

function parseTrainerProfile(raw: unknown, errors: string[]): TrainerProfileInput | undefined {
  if (raw === undefined || raw === null) return undefined;
  if (typeof raw !== 'object' || Array.isArray(raw)) {
    errors.push('trainerProfile: debe ser un objeto');
    return undefined;
  }
  const body = raw as Record<string, unknown>;
  const profile: TrainerProfileInput = {};

  for (const field of ['hourlyRate', 'perStudentRate'] as const) {
    const value = body[field];
    if (value === undefined) continue;
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > RATE_MAX) {
      errors.push(`trainerProfile.${field}: debe ser un número mayor o igual a 0`);
    } else {
      profile[field] = Math.round(value * 100) / 100;
    }
  }

  for (const [field, max] of [
    ['specialty', SPECIALTY_MAX_LENGTH],
    ['bio', BIO_MAX_LENGTH],
  ] as const) {
    const value = body[field];
    if (value === undefined) continue;
    if (value !== null && (typeof value !== 'string' || value.trim().length > max)) {
      errors.push(`trainerProfile.${field}: debe ser un texto de hasta ${max} caracteres`);
    } else {
      profile[field] = value?.trim() || null;
    }
  }

  const availability = parseAvailability(body.availability, errors);
  if (availability) profile.availability = availability;

  return profile;
}

/** `reassignStudentsTo` opcional: a qué entrenador pasan los alumnos. */
function parseReassignTo(raw: unknown, errors: string[]): string | null {
  const value = raw ?? null;
  if (value === null || value === '') return null;
  if (!isUuid(value)) {
    errors.push('reassignStudentsTo: debe ser un UUID válido');
    return null;
  }
  return value;
}

// ───────────────────────── DTOs de entrada ─────────────────────────

/** GET /api/admin/users?role=&status=&search=&page=&pageSize= */
export class ListUsersQueryDto {
  constructor(
    public readonly role: Role | undefined,
    public readonly status: UserStatus | undefined,
    public readonly search: string | undefined,
    public readonly pagination: PaginationDto,
  ) {}

  static fromQuery(query: Record<string, unknown>): ListUsersQueryDto {
    const errors: string[] = [];
    // Un filtro vacío (?role=) se trata como "sin filtro".
    const role = query.role || undefined;
    const status = query.status || undefined;

    if (role !== undefined && !isOneOf(role, ROLES)) {
      errors.push(`role: debe ser uno de ${ROLES.join(', ')}`);
    }
    if (status !== undefined && !isOneOf(status, STATUSES)) {
      errors.push(`status: debe ser uno de ${STATUSES.join(', ')}`);
    }
    if (errors.length > 0) throw HttpError.validation(errors);

    const search = typeof query.search === 'string' ? query.search.trim() : '';
    return new ListUsersQueryDto(
      role as Role | undefined,
      status as UserStatus | undefined,
      search || undefined,
      PaginationDto.fromQuery(query),
    );
  }
}

/** Parámetro :id de la URL. */
export class UserIdParamsDto {
  constructor(public readonly id: string) {}

  static fromParams(params: Record<string, unknown>): UserIdParamsDto {
    if (!isUuid(params.id)) throw HttpError.validation(['id: debe ser un UUID válido']);
    return new UserIdParamsDto(params.id);
  }
}

/** POST /api/admin/users */
export class CreateUserDto {
  constructor(
    public readonly email: string,
    public readonly password: string,
    public readonly firstName: string,
    public readonly lastName: string,
    public readonly phone: string | null,
    public readonly role: Role,
  ) {}

  static fromBody(body: any): CreateUserDto {
    const errors: string[] = [];
    const data = parsePersonalData(body, errors);

    // La contraseña no se recorta: los espacios son parte de ella.
    const { PASSWORD_MIN_LENGTH: min, PASSWORD_MAX_LENGTH: max } = AUTH_CONFIG;
    if (typeof body?.password !== 'string' || body.password.length < min) {
      errors.push(`password: debe tener al menos ${min} caracteres`);
    } else if (body.password.length > max) {
      errors.push(`password: no puede superar ${max} caracteres`);
    }

    // Si no se indica rol, se crea como alumno.
    const role = body?.role ?? Role.MEMBER;
    if (!isOneOf(role, ROLES)) errors.push(`role: debe ser uno de ${ROLES.join(', ')}`);

    if (errors.length > 0) throw HttpError.validation(errors);
    return new CreateUserDto(
      data.email,
      body.password,
      data.firstName,
      data.lastName,
      data.phone,
      role,
    );
  }
}

/**
 * PUT /api/admin/users/:id
 * Reemplaza los datos personales. El rol y el estado tienen sus propios endpoints (PATCH).
 */
export class UpdateUserDto implements PersonalData {
  constructor(
    public readonly email: string,
    public readonly firstName: string,
    public readonly lastName: string,
    public readonly phone: string | null,
    /** Solo para entrenadores; `undefined` si el request no lo trae. */
    public readonly trainerProfile?: TrainerProfileInput,
  ) {}

  static fromBody(body: any): UpdateUserDto {
    const errors: string[] = [];
    const data = parsePersonalData(body, errors);
    const trainerProfile = parseTrainerProfile(body?.trainerProfile, errors);
    if (errors.length > 0) throw HttpError.validation(errors);
    return new UpdateUserDto(data.email, data.firstName, data.lastName, data.phone, trainerProfile);
  }
}

/** PATCH /api/admin/users/:id/role */
export class ChangeRoleDto {
  constructor(
    public readonly role: Role,
    /** Solo si el usuario deja de ser entrenador: a qué entrenador pasan sus alumnos. */
    public readonly reassignStudentsTo: string | null,
  ) {}

  static fromBody(body: any): ChangeRoleDto {
    const errors: string[] = [];
    if (!isOneOf(body?.role, ROLES)) errors.push(`role: debe ser uno de ${ROLES.join(', ')}`);

    const reassignTo = parseReassignTo(body?.reassignStudentsTo, errors);

    if (errors.length > 0) throw HttpError.validation(errors);
    return new ChangeRoleDto(body.role, reassignTo);
  }
}

/** PATCH /api/admin/users/:id/status */
export class ChangeStatusDto {
  constructor(
    public readonly status: UserStatus,
    /** Solo al desactivar a un entrenador: a quién pasan sus alumnos. */
    public readonly reassignStudentsTo: string | null = null,
  ) {}

  static fromBody(body: any): ChangeStatusDto {
    const errors: string[] = [];
    if (!isOneOf(body?.status, STATUSES)) {
      errors.push(`status: debe ser uno de ${STATUSES.join(', ')}`);
    }
    const reassignTo = parseReassignTo(body?.reassignStudentsTo, errors);
    if (errors.length > 0) throw HttpError.validation(errors);
    return new ChangeStatusDto(body.status, reassignTo);
  }
}

/** Query de DELETE /api/admin/users/:id?reassignStudentsTo= */
export class DeleteUserQueryDto {
  constructor(public readonly reassignStudentsTo: string | null) {}

  static fromQuery(query: Record<string, unknown>): DeleteUserQueryDto {
    const errors: string[] = [];
    const reassignTo = parseReassignTo(query.reassignStudentsTo, errors);
    if (errors.length > 0) throw HttpError.validation(errors);
    return new DeleteUserQueryDto(reassignTo);
  }
}

// ───────────────────────── DTOs de salida ─────────────────────────

/** Lo que devuelve el repository: usuario + sus perfiles + cantidad de alumnos a cargo. */
export type UserWithProfiles = Prisma.UserGetPayload<{
  include: {
    memberProfile: true;
    trainerProfile: { include: { availability: true } };
    _count: { select: { students: true } };
  };
}>;

export interface MemberProfileResponseDto {
  trainerId: string | null;
  onboardingCompleted: boolean;
  /** YYYY-MM-DD */
  membershipStartDate: string;
}

export interface TrainerProfileResponseDto {
  specialty: string | null;
  bio: string | null;
  hourlyRate: number;
  perStudentRate: number;
  studentsCount: number;
  availability: AvailabilitySlot[];
}

/**
 * Datos de un usuario para el panel del admin.
 * Solo se muestra el perfil que corresponde al rol actual: si un entrenador pasó a ser alumno,
 * su perfil de entrenador queda guardado (historial) pero no se devuelve.
 * Nunca incluye passwordHash ni deletedAt.
 */
export class UserResponseDto {
  constructor(
    public readonly id: string,
    public readonly email: string,
    public readonly firstName: string,
    public readonly lastName: string,
    public readonly fullName: string,
    public readonly phone: string | null,
    public readonly role: Role,
    public readonly status: UserStatus,
    public readonly memberProfile: MemberProfileResponseDto | null,
    public readonly trainerProfile: TrainerProfileResponseDto | null,
    public readonly createdAt: string,
    public readonly updatedAt: string,
  ) {}

  static fromEntity(user: UserWithProfiles): UserResponseDto {
    const member = user.role === Role.MEMBER ? user.memberProfile : null;
    const trainer = user.role === Role.TRAINER ? user.trainerProfile : null;

    return new UserResponseDto(
      user.id,
      user.email,
      user.firstName,
      user.lastName,
      `${user.firstName} ${user.lastName}`,
      user.phone,
      user.role,
      user.status,
      member && {
        trainerId: member.trainerId,
        onboardingCompleted: member.onboardingCompleted,
        membershipStartDate: member.membershipStartDate.toISOString().slice(0, 10),
      },
      trainer && {
        specialty: trainer.specialty,
        bio: trainer.bio,
        hourlyRate: trainer.hourlyRate.toNumber(),
        perStudentRate: trainer.perStudentRate.toNumber(),
        studentsCount: user._count.students,
        availability: sortSlots(trainer.availability),
      },
      user.createdAt.toISOString(),
      user.updatedAt.toISOString(),
    );
  }
}
