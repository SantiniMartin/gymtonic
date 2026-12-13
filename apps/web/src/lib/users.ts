/** Gestión de usuarios (panel del admin): tipos, consulta y armado de los cuerpos del API. */
import { ApiError, describeApiError, type Role } from './api';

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
    },
  }),
});

/** El mensaje del API más el detalle de cada campo inválido, si lo hay. */
export function userErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof ApiError && Array.isArray(err.details)) return err.details.join(' · ');
  return describeApiError(err, fallback);
}
