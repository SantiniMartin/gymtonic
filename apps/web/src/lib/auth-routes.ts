import type { AuthUser, Role } from './api';

/** Pantalla de inicio de cada rol. */
export const ROLE_HOME: Record<Role, string> = {
  ADMIN: '/admin',
  TRAINER: '/trainer',
  MEMBER: '/member',
};

export const ROLE_LABEL: Record<Role, string> = {
  ADMIN: 'Administrador',
  TRAINER: 'Entrenador',
  MEMBER: 'Socio',
};

/** Un socio con el alta sin terminar tiene que pasar primero por el onboarding. */
export function needsOnboarding(user: AuthUser): boolean {
  return user.role === 'MEMBER' && user.onboardingCompleted === false;
}

/** Ruta a la que va el usuario al entrar a `/` o después de iniciar sesión. */
export function homePathFor(user: AuthUser): string {
  if (needsOnboarding(user)) return '/onboarding';
  return ROLE_HOME[user.role];
}

/**
 * Valida el parámetro `?next=`: solo rutas internas (evita redirecciones abiertas hacia otros
 * dominios, como `//evil.com` o `/\evil.com`).
 */
export function safeNextPath(next: string | null | undefined): string | null {
  if (!next || !next.startsWith('/') || next.startsWith('//') || next.startsWith('/\\')) {
    return null;
  }
  return next;
}

/** Destino después del login: respeta `next` solo si pertenece al área del rol. */
export function postLoginPath(user: AuthUser, next: string | null | undefined): string {
  const target = safeNextPath(next);
  if (!target || needsOnboarding(user)) return homePathFor(user);
  const home = ROLE_HOME[user.role];
  return target === home || target.startsWith(`${home}/`) ? target : home;
}
