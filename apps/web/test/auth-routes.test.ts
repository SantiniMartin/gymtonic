import { describe, expect, it } from 'vitest';
import type { AuthUser } from '@/lib/api';
import { homePathFor, postLoginPath, safeNextPath } from '@/lib/auth-routes';
import { evaluatePassword } from '@/lib/password-strength';
import { isNavItemActive } from '@/lib/navigation';

function user(partial: Partial<AuthUser>): AuthUser {
  return {
    id: 'u',
    email: 'u@gymtonic.local',
    firstName: 'U',
    lastName: 'Ser',
    fullName: 'U Ser',
    phone: null,
    role: 'MEMBER',
    onboardingCompleted: true,
    ...partial,
  };
}

describe('homePathFor', () => {
  it('lleva a cada rol a su inicio', () => {
    expect(homePathFor(user({ role: 'ADMIN', onboardingCompleted: null }))).toBe('/admin');
    expect(homePathFor(user({ role: 'TRAINER', onboardingCompleted: null }))).toBe('/trainer');
    expect(homePathFor(user({ role: 'MEMBER' }))).toBe('/member');
  });

  it('manda al socio con el alta pendiente al onboarding', () => {
    expect(homePathFor(user({ role: 'MEMBER', onboardingCompleted: false }))).toBe('/onboarding');
  });
});

describe('safeNextPath / postLoginPath', () => {
  it('rechaza redirecciones a otros dominios', () => {
    expect(safeNextPath('https://evil.com')).toBeNull();
    expect(safeNextPath('//evil.com')).toBeNull();
    expect(safeNextPath('/\\evil.com')).toBeNull();
    expect(safeNextPath('/member/routines')).toBe('/member/routines');
  });

  it('respeta next solo dentro del área del rol', () => {
    const admin = user({ role: 'ADMIN', onboardingCompleted: null });
    expect(postLoginPath(admin, '/admin/users')).toBe('/admin/users');
    expect(postLoginPath(admin, '/member')).toBe('/admin');
    expect(postLoginPath(admin, '/administrador')).toBe('/admin');
    expect(postLoginPath(admin, null)).toBe('/admin');
  });

  it('el onboarding pendiente tiene prioridad sobre next', () => {
    expect(postLoginPath(user({ onboardingCompleted: false }), '/member/routines')).toBe(
      '/onboarding',
    );
  });
});

describe('evaluatePassword', () => {
  it('mide los 3 requisitos del diseño', () => {
    expect(evaluatePassword('')).toMatchObject({ level: 'empty', metCount: 0, isValid: false });
    expect(evaluatePassword('abc')).toMatchObject({ level: 'weak', isValid: false });
    expect(evaluatePassword('abcdefgh1')).toMatchObject({ level: 'medium', metCount: 2 });
    expect(evaluatePassword('Gymtonic123')).toMatchObject({ level: 'strong', isValid: true });
  });

  it('acepta mayúsculas con tilde y rechaza más de 128 caracteres', () => {
    expect(evaluatePassword('Ñandú2026x').isValid).toBe(true);
    expect(evaluatePassword(`A1${'x'.repeat(127)}`).isValid).toBe(false);
  });
});

describe('isNavItemActive', () => {
  it('la raíz del rol solo se activa en coincidencia exacta', () => {
    expect(isNavItemActive('/member', '/member', '/member')).toBe(true);
    expect(isNavItemActive('/member/routines', '/member', '/member')).toBe(false);
    expect(isNavItemActive('/member/routines/3', '/member/routines', '/member')).toBe(true);
    expect(isNavItemActive('/member/routinesx', '/member/routines', '/member')).toBe(false);
  });
});
