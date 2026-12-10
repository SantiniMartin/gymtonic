import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import type { AuthUser } from '@/lib/api';

const replace = vi.fn();
let pathname = '/admin/users';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace, push: vi.fn() }),
  usePathname: () => pathname,
}));

const authState: { status: string; user: AuthUser | null } = { status: 'loading', user: null };
vi.mock('@/lib/auth-context', () => ({
  useAuth: () => authState,
}));

const { RequireRole } = await import('@/components/auth/RequireRole');
const { RequireOnboarding } = await import('@/components/auth/RequireOnboarding');

function member(onboardingCompleted: boolean): AuthUser {
  return {
    id: 'm',
    email: 'm@gymtonic.local',
    firstName: 'M',
    lastName: 'Ember',
    fullName: 'M Ember',
    phone: null,
    role: 'MEMBER',
    onboardingCompleted,
  };
}

beforeEach(() => {
  replace.mockReset();
  pathname = '/admin/users';
});

afterEach(cleanup);

describe('RequireRole', () => {
  it('muestra el loader mientras se recupera la sesión', () => {
    Object.assign(authState, { status: 'loading', user: null });
    render(<RequireRole roles={['ADMIN']}>secreto</RequireRole>);
    expect(screen.queryByText('secreto')).toBeNull();
    expect(screen.getByRole('status')).toBeTruthy();
    expect(replace).not.toHaveBeenCalled();
  });

  it('sin sesión manda al login conservando la ruta', async () => {
    Object.assign(authState, { status: 'unauthenticated', user: null });
    render(<RequireRole roles={['ADMIN']}>secreto</RequireRole>);
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/login?next=%2Fadmin%2Fusers'));
    expect(screen.queryByText('secreto')).toBeNull();
  });

  it('un rol no autorizado vuelve a su propio inicio sin ver el contenido', async () => {
    Object.assign(authState, { status: 'authenticated', user: member(true) });
    render(<RequireRole roles={['ADMIN']}>secreto</RequireRole>);
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/member'));
    expect(screen.queryByText('secreto')).toBeNull();
  });

  it('con el rol correcto muestra el contenido', () => {
    Object.assign(authState, { status: 'authenticated', user: member(true) });
    render(<RequireRole roles={['MEMBER']}>contenido del socio</RequireRole>);
    expect(screen.getByText('contenido del socio')).toBeTruthy();
    expect(replace).not.toHaveBeenCalled();
  });
});

describe('RequireOnboarding', () => {
  it('manda al onboarding si el alta está pendiente', async () => {
    Object.assign(authState, { status: 'authenticated', user: member(false) });
    render(<RequireOnboarding>portal</RequireOnboarding>);
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/onboarding'));
    expect(screen.queryByText('portal')).toBeNull();
  });

  it('deja pasar al socio con el alta completa', () => {
    Object.assign(authState, { status: 'authenticated', user: member(true) });
    render(<RequireOnboarding>portal</RequireOnboarding>);
    expect(screen.getByText('portal')).toBeTruthy();
  });
});
