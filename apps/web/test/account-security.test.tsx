import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { AuthUser } from '@/lib/api';

const apiMock = vi.fn();
class FakeApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public code?: string,
    public details?: unknown,
  ) {
    super(message);
  }
}
vi.mock('@/lib/api', () => ({
  api: (...a: unknown[]) => apiMock(...a),
  ApiError: FakeApiError,
  describeApiError: (_e: unknown, f: string) => f,
}));

const setTheme = vi.fn();
vi.mock('@/lib/theme-context', () => ({
  useTheme: () => ({ theme: 'dark', setTheme }),
}));

const { AccountSecurityModal } = await import('@/components/AccountSecurityModal');

const user = (role: AuthUser['role']): AuthUser => ({
  id: 'u',
  email: 'juan@gymtonic.local',
  firstName: 'Juan',
  lastName: 'Pérez',
  fullName: 'Juan Pérez',
  phone: null,
  role,
  onboardingCompleted: role === 'MEMBER' ? true : null,
});

const onPasswordChanged = vi.fn();
const onLogout = vi.fn();

function renderModal(role: AuthUser['role'] = 'MEMBER') {
  return render(
    <AccountSecurityModal
      open
      onClose={vi.fn()}
      user={user(role)}
      onLogout={onLogout}
      onPasswordChanged={onPasswordChanged}
    />,
  );
}

const field = (label: string) => screen.getByLabelText(label) as HTMLInputElement;
const type = (label: string, value: string) =>
  fireEvent.change(field(label), { target: { value } });

describe('AccountSecurityModal', () => {
  beforeEach(() => {
    apiMock.mockReset();
    onPasswordChanged.mockReset();
    onLogout.mockReset();
    setTheme.mockReset();
  });
  afterEach(cleanup);

  it('muestra los datos del usuario como solo lectura', () => {
    renderModal();
    expect(field('Nombre').value).toBe('Juan Pérez');
    expect(field('Email').readOnly).toBe(true);
    expect(field('Teléfono').value).toBe('Sin cargar');
  });

  it('el socio guarda su fecha de nacimiento con PATCH /me/profile', async () => {
    apiMock.mockResolvedValue({ birthDate: '2000-05-14' });
    renderModal();
    type('Fecha de nacimiento', '2000-05-14');
    fireEvent.click(screen.getByRole('button', { name: 'Guardar perfil' }));

    await waitFor(() =>
      expect(apiMock).toHaveBeenCalledWith('/me/profile', {
        method: 'PATCH',
        json: { birthDate: '2000-05-14' },
      }),
    );
    expect((await screen.findByRole('status')).textContent).toContain('14/05/2000');
  });

  it('entrenador y admin no ven la fecha de nacimiento', () => {
    renderModal('TRAINER');
    expect(screen.queryByLabelText('Fecha de nacimiento')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Guardar perfil' })).toBeNull();
  });

  it('no permite actualizar con una clave débil o sin confirmar', () => {
    renderModal();
    const submit = screen.getByRole('button', { name: 'Actualizar contraseña' });
    type('Contraseña actual', 'Gymtonic123');
    type('Nueva contraseña', 'abc');
    type('Confirmar nueva contraseña', 'abc');
    expect((submit as HTMLButtonElement).disabled).toBe(true);

    type('Nueva contraseña', 'NuevaClave2026');
    expect((submit as HTMLButtonElement).disabled).toBe(true); // no coincide
    expect(screen.getByText('Las contraseñas no coinciden.')).toBeTruthy();

    type('Confirmar nueva contraseña', 'NuevaClave2026');
    expect((submit as HTMLButtonElement).disabled).toBe(false);
  });

  it('muestra "contraseña actual incorrecta" en el campo correspondiente', async () => {
    apiMock.mockRejectedValue(
      new FakeApiError(400, 'La contraseña actual es incorrecta', 'BAD_REQUEST'),
    );
    renderModal();
    type('Contraseña actual', 'mal');
    type('Nueva contraseña', 'NuevaClave2026');
    type('Confirmar nueva contraseña', 'NuevaClave2026');
    fireEvent.click(screen.getByRole('button', { name: 'Actualizar contraseña' }));

    expect(await screen.findByText('La contraseña actual es incorrecta')).toBeTruthy();
    expect(onPasswordChanged).not.toHaveBeenCalled();
  });

  it('al cambiar la contraseña llama a PATCH /auth/password y avisa al padre', async () => {
    apiMock.mockResolvedValue(null);
    renderModal();
    type('Contraseña actual', 'Gymtonic123');
    type('Nueva contraseña', 'NuevaClave2026');
    type('Confirmar nueva contraseña', 'NuevaClave2026');
    fireEvent.click(screen.getByRole('button', { name: 'Actualizar contraseña' }));

    await waitFor(() => expect(onPasswordChanged).toHaveBeenCalledTimes(1));
    expect(apiMock).toHaveBeenCalledWith('/auth/password', {
      method: 'PATCH',
      json: { currentPassword: 'Gymtonic123', newPassword: 'NuevaClave2026' },
    });
  });

  it('cambia el tema y cierra sesión', () => {
    renderModal();
    fireEvent.click(screen.getByRole('radio', { name: /Modo Claro/ }));
    expect(setTheme).toHaveBeenCalledWith('light');
    fireEvent.click(screen.getByRole('button', { name: /Cerrar sesión en este dispositivo/ }));
    expect(onLogout).toHaveBeenCalled();
  });
});
