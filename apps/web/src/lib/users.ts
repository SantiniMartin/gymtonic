/** Gestión de usuarios (panel del admin): tipos, consulta y armado de los cuerpos del API. */
import { ApiError, describeApiError, type Role } from './api';
import { dayName, sortSlots, toMinutes, WEEK_DAYS, type TimeSlot } from './schedule';

export type UserStatus = 'ACTIVE' | 'INACTIVE';

export interface AdminUser {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  fullName: string;
  phone: string | null;
  role: Role;
  status: UserStatus;
  memberProfile: { trainerId: string | null; onboardingCompleted: boolean } | null;
  trainerProfile: {
    specialty: string | null;
    bio: string | null;
    hourlyRate: number;
    perStudentRate: number;
    studentsCount: number;
    availability: TimeSlot[];
  } | null;
}

export interface UserPage {
  items: AdminUser[];
  total: number;
  page: number;
  pageSize: number;
}

export const PAGE_SIZE = 8;
export const PASSWORD_MIN_LENGTH = 8;

export const ROLE_LABELS: Record<Role, string> = {
  MEMBER: 'Socio',
  TRAINER: 'Entrenador',
  ADMIN: 'Administrador',
};

export function usersPath(q: { role: Role | ''; search: string; page: number }): string {
  const params = new URLSearchParams();
  if (q.role) params.set('role', q.role);
  if (q.search) params.set('search', q.search);
  params.set('page', String(q.page));
  params.set('pageSize', String(PAGE_SIZE));
  return `/admin/users?${params.toString()}`;
}

/** Alumnos que quedarían sin entrenador si el usuario cambia de rol o deja de estar activo. */
export const studentsAtRisk = (user: AdminUser): number =>
  user.role === 'TRAINER' ? (user.trainerProfile?.studentsCount ?? 0) : 0;

export interface UserFormValues {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  role: Role;
  password: string;
  hourlyRate: string;
  perStudentRate: string;
  specialty: string;
  bio: string;
  availability: TimeSlot[];
}

export function formValues(user: AdminUser | null): UserFormValues {
  const trainer = user?.trainerProfile;
  return {
    firstName: user?.firstName ?? '',
    lastName: user?.lastName ?? '',
    email: user?.email ?? '',
    phone: user?.phone ?? '',
    role: user?.role ?? 'MEMBER',
    password: '',
    hourlyRate: trainer ? String(trainer.hourlyRate) : '',
    perStudentRate: trainer ? String(trainer.perStudentRate) : '',
    specialty: trainer?.specialty ?? '',
    bio: trainer?.bio ?? '',
    availability: trainer?.availability ?? [],
  };
}

const personal = (v: UserFormValues) => ({
  firstName: v.firstName.trim(),
  lastName: v.lastName.trim(),
  email: v.email.trim(),
  phone: v.phone.trim() || null,
});

export const createBody = (v: UserFormValues) => ({
  ...personal(v),
  role: v.role,
  password: v.password,
});

/** El perfil de entrenador solo se envía si el usuario ya es entrenador. */
export const updateBody = (v: UserFormValues, user: AdminUser) => ({
  ...personal(v),
  ...(user.role === 'TRAINER' && {
    trainerProfile: {
      hourlyRate: Number(v.hourlyRate || 0),
      perStudentRate: Number(v.perStudentRate || 0),
      specialty: v.specialty.trim() || null,
      bio: v.bio.trim() || null,
      availability: v.availability,
    },
  }),
});

/**
 * Suma a la disponibilidad la misma franja en cada día elegido. Devuelve la lista nueva, o el
 * motivo por el que no se puede: dos franjas del mismo día no pueden superponerse ni tocarse.
 */
export function addAvailability(
  current: readonly TimeSlot[],
  days: readonly number[],
  startTime: string,
  endTime: string,
): { slots: TimeSlot[] } | { error: string } {
  if (days.length === 0) return { error: 'Elegí al menos un día.' };
  if (!startTime || !endTime) return { error: 'Completá la hora de inicio y de fin.' };
  if (toMinutes(startTime) >= toMinutes(endTime)) {
    return { error: 'La hora de fin tiene que ser posterior a la de inicio.' };
  }
  const clash = current.find(
    (s) => days.includes(s.dayOfWeek) && startTime <= s.endTime && endTime >= s.startTime,
  );
  if (clash) {
    return {
      error: `Se superpone o se pega con la franja del ${dayName(clash.dayOfWeek).toLowerCase()} de ${clash.startTime} a ${clash.endTime}: quitala y cargá una sola.`,
    };
  }
  const added = WEEK_DAYS.filter((d) => days.includes(d.value)).map((d) => ({
    dayOfWeek: d.value,
    startTime,
    endTime,
  }));
  return { slots: sortSlots([...current, ...added]) };
}

/** El mensaje del API más el detalle de cada campo inválido, si lo hay. */
export function userErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof ApiError && Array.isArray(err.details)) return err.details.join(' · ');
  return describeApiError(err, fallback);
}
