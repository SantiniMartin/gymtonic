import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { ApiError, type AuthUser } from '@/lib/api';

const replace = vi.fn();
vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace, push: vi.fn() }),
  usePathname: () => '/onboarding',
}));

const refreshUser = vi.fn();
const user: AuthUser = {
  id: 'm1',
  email: 'nuevo.alumno@gymtonic.local',
  firstName: 'Lucas',
  lastName: 'Nuevo',
  fullName: 'Lucas Nuevo',
  phone: null,
  role: 'MEMBER',
  onboardingCompleted: false,
};
vi.mock('@/lib/auth-context', () => ({
  useAuth: () => ({ status: 'authenticated', user, refreshUser, logout: vi.fn() }),
}));

const apiMock = vi.fn();
vi.mock('@/lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api')>()),
  api: (...args: unknown[]) => apiMock(...args),
}));

const { default: OnboardingPage } = await import('@/app/onboarding/page');

const week = (start: string, end: string, days: number[]) =>
  days.map((dayOfWeek) => ({ dayOfWeek, startTime: start, endTime: end }));

const TRAINERS = {
  items: [
    {
      id: 'laura',
      fullName: 'Laura Gómez',
      specialty: 'Hipertrofia y fuerza',
      bio: null,
      availability: week('16:00', '21:00', [1, 2, 3, 4, 5]),
    },
    {
      id: 'diego',
      fullName: 'Diego Ruiz',
      specialty: 'Funcional',
      bio: null,
      availability: week('08:00', '14:00', [1, 3, 5]),
    },
  ],
};

beforeEach(() => {
  replace.mockReset();
  refreshUser.mockReset().mockResolvedValue({ ...user, onboardingCompleted: true });
  apiMock.mockReset().mockImplementation(async (path: string) => {
    if (path.startsWith('/trainers')) return TRAINERS;
    return {};
  });
});

afterEach(cleanup);

async function addSlot(day: string, start?: string, end?: string) {
  fireEvent.click(screen.getByRole('button', { name: /Agregar (una|otra) franja/ }));
  const dialog = await screen.findByRole('dialog');
  fireEvent.click(within(dialog).getByRole('button', { name: day }));
  if (start)
    fireEvent.change(within(dialog).getByLabelText('Hora de inicio'), { target: { value: start } });
  if (end)
    fireEvent.change(within(dialog).getByLabelText('Hora de fin'), { target: { value: end } });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Guardar horario' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
}

describe('Onboarding del socio', () => {
  it('no deja finalizar sin franjas ni entrenador', async () => {
    render(<OnboardingPage />);
    expect(await screen.findByText('Prof. Laura Gómez')).toBeTruthy();
    const finish = screen.getByRole('button', { name: /Finalizar alta/ });
    expect((finish as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText(/al menos una franja/)).toBeTruthy();
  });

  it('rechaza en el modal una franja que se superpone', async () => {
    render(<OnboardingPage />);
    await addSlot('Lun', '18:00', '19:30');
    fireEvent.click(screen.getByRole('button', { name: /Agregar otra franja/ }));
    const dialog = await screen.findByRole('dialog');
    // El diálogo propone el primer día libre: se vuelve al lunes, que ya tiene una franja.
    fireEvent.click(within(dialog).getByRole('button', { name: 'Lun' }));
    fireEvent.change(within(dialog).getByLabelText('Hora de inicio'), {
      target: { value: '19:00' },
    });
    fireEvent.change(within(dialog).getByLabelText('Hora de fin'), { target: { value: '20:00' } });
    expect(within(dialog).getByText(/se superpone/i)).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Guardar horario' }));
    expect(screen.getAllByRole('button', { name: /Quitar franja/ })).toHaveLength(1);
  });

  it('calcula la compatibilidad y preselecciona al entrenador que mejor cubre', async () => {
    render(<OnboardingPage />);
    await screen.findByText('Prof. Diego Ruiz');
    await addSlot('Lun', '18:00', '19:30');
    await addSlot('Vie', '19:00', '20:30');

    const laura = screen.getByRole('radio', { name: /Laura Gómez/ });
    const diego = screen.getByRole('radio', { name: /Diego Ruiz/ });
    expect(laura.getAttribute('aria-checked')).toBe('true');
    expect(within(laura).getByText('100% compatible')).toBeTruthy();
    expect(within(diego).getByText('0% compatible')).toBeTruthy();
  });

  it('finaliza: guarda la fecha, envía el alta, refresca la sesión y va a /member', async () => {
    render(<OnboardingPage />);
    await screen.findByText('Prof. Laura Gómez');
    fireEvent.change(screen.getByLabelText(/Fecha de nacimiento/), {
      target: { value: '2000-05-14' },
    });
    await addSlot('Lun', '18:00', '19:30');

    const finish = screen.getByRole('button', { name: /Finalizar alta/ });
    await waitFor(() => expect((finish as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(finish);

    await waitFor(() => expect(replace).toHaveBeenCalledWith('/member'));
    expect(apiMock).toHaveBeenCalledWith('/me/profile', {
      method: 'PATCH',
      json: { birthDate: '2000-05-14' },
    });
    expect(apiMock).toHaveBeenCalledWith('/me/onboarding', {
      method: 'POST',
      json: {
        trainerId: 'laura',
        schedules: [{ dayOfWeek: 1, startTime: '18:00', endTime: '19:30' }],
      },
    });
    expect(refreshUser).toHaveBeenCalled();
  });

  it('muestra el error del servidor y no redirige', async () => {
    apiMock.mockImplementation(async (path: string) => {
      if (path.startsWith('/trainers')) return TRAINERS;
      throw new ApiError(409, 'Los horarios seleccionados se superponen', 'CONFLICT');
    });
    render(<OnboardingPage />);
    await screen.findByText('Prof. Laura Gómez');
    await addSlot('Lun', '18:00', '19:30');
    fireEvent.click(screen.getByRole('button', { name: /Finalizar alta/ }));

    expect(await screen.findByText(/se superponen/)).toBeTruthy();
    expect(replace).not.toHaveBeenCalledWith('/member');
  });
});
