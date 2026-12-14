import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import AdminUsersPage from '@/app/admin/users/page';
import { api, type ApiOptions } from '@/lib/api';
import { addAvailability, type AdminUser } from '@/lib/users';

vi.mock('@/lib/api', () => ({
  api: vi.fn(),
  describeApiError: (_: unknown, fallback: string) => fallback,
  ApiError: class extends Error {},
}));
vi.mock('@/lib/auth-context', () => ({ useAuth: () => ({ user: { id: 'me' } }) }));

const mockApi = vi.mocked(api);

const base = (id: string, firstName: string, over: Partial<AdminUser>): AdminUser => ({
  id,
  email: `${id}@gym.local`,
  firstName,
  lastName: 'Test',
  fullName: `${firstName} Test`,
  phone: null,
  role: 'MEMBER',
  status: 'ACTIVE',
  memberProfile: null,
  trainerProfile: null,
  ...over,
});

const trainer = (id: string, name: string, students: number) =>
  base(id, name, {
    role: 'TRAINER',
    trainerProfile: {
      specialty: 'Fuerza',
      bio: null,
      hourlyRate: 5500,
      perStudentRate: 100,
      studentsCount: students,
      availability: [],
    },
  });

const laura = trainer('laura', 'Laura', 12);
const diego = trainer('diego', 'Diego', 9);
const juan = base('juan', 'Juan', {
  memberProfile: { trainerId: 'laura', onboardingCompleted: true },
});
const me = base('me', 'Admin', { role: 'ADMIN' });

const calls = (method: string) =>
  mockApi.mock.calls.filter(([, o]) => (o as ApiOptions | undefined)?.method === method);

beforeEach(() => {
  mockApi.mockReset();
  mockApi.mockImplementation((path: string, options?: ApiOptions) => {
    if (options?.method === 'POST' && path === '/admin/users')
      return Promise.resolve(juan as never);
    if (options?.method) return Promise.resolve(laura as never);
    if (path.startsWith('/admin/users/')) return Promise.resolve(laura as never);
    const items = path.includes('role=TRAINER') ? [laura, diego] : [juan, laura, me];
    return Promise.resolve({ items, total: items.length, page: 1, pageSize: 8 } as never);
  });
  window.matchMedia = vi.fn().mockReturnValue({ matches: true }) as never;
});

afterEach(cleanup);

const panel = () =>
  within(screen.getByRole('complementary', { name: 'Alta y edición de usuario' }));
const row = async (name: string) =>
  within(await screen.findByRole('list', { name: 'Usuarios' })).getByRole('button', {
    name: new RegExp(`^${name}`),
  });
const dialog = () => within(screen.getByRole('dialog'));

describe('disponibilidad en sala', () => {
  const monday = { dayOfWeek: 1, startTime: '16:00', endTime: '21:00' };

  it('suma la franja en cada día elegido, ordenada', () => {
    expect(addAvailability([monday], [3, 2], '09:00', '13:00')).toEqual({
      slots: [
        monday,
        { dayOfWeek: 2, startTime: '09:00', endTime: '13:00' },
        { dayOfWeek: 3, startTime: '09:00', endTime: '13:00' },
      ],
    });
  });

  it.each([
    ['sin días', [], '09:00', '13:00'],
    ['sin horas', [1], '', ''],
    ['con el fin antes del inicio', [1], '13:00', '09:00'],
    ['superpuesta', [1], '20:00', '22:00'],
    ['contigua', [1], '21:00', '22:00'],
  ] as const)('rechaza una franja %s', (_nombre, days, from, to) => {
    expect(addAvailability([monday], days, from, to)).toHaveProperty('error');
  });
});

describe('AdminUsersPage', () => {
  it('carga la disponibilidad de un entrenador y la envía al guardar', async () => {
    render(<AdminUsersPage />);
    fireEvent.click(await row('Laura Test'));
    const form = panel();

    fireEvent.click(await form.findByRole('button', { name: 'Lunes' }));
    fireEvent.click(form.getByRole('button', { name: 'Martes' }));
    fireEvent.change(form.getByLabelText('Desde'), { target: { value: '16:00' } });
    fireEvent.change(form.getByLabelText('Hasta'), { target: { value: '21:00' } });
    fireEvent.click(form.getByRole('button', { name: '+ Agregar franja' }));
    fireEvent.click(form.getByRole('button', { name: 'Quitar Martes 16:00–21:00' }));
    fireEvent.click(form.getByRole('button', { name: 'Guardar perfil de entrenador' }));

    await vi.waitFor(() => expect(calls('PUT')).toHaveLength(1));
    const [, options] = calls('PUT')[0]!;
    expect((options as ApiOptions).json).toMatchObject({
      trainerProfile: {
        availability: [{ dayOfWeek: 1, startTime: '16:00', endTime: '21:00' }],
      },
    });
  });

  it('lista los usuarios con el detalle según el rol', async () => {
    render(<AdminUsersPage />);

    expect((await row('Juan Test')).textContent).toContain('Laura Test');
    expect((await row('Laura Test')).textContent).toContain('12 alumnos');
  });

  it('da de alta un socio con contraseña inicial', async () => {
    render(<AdminUsersPage />);
    const form = panel();
    fireEvent.change(form.getByLabelText('Nombre'), { target: { value: 'Valen' } });
    fireEvent.change(form.getByLabelText('Apellido'), { target: { value: 'Sosa' } });
    fireEvent.change(form.getByLabelText('Email'), { target: { value: 'v@gym.local' } });
    fireEvent.change(form.getByLabelText('Contraseña inicial'), {
      target: { value: 'secreta123' },
    });
    fireEvent.click(form.getByRole('button', { name: 'Crear cuenta de usuario' }));

    expect(await screen.findByText('Cuenta creada para Juan Test.')).toBeTruthy();
    expect(mockApi).toHaveBeenCalledWith('/admin/users', {
      method: 'POST',
      json: {
        firstName: 'Valen',
        lastName: 'Sosa',
        email: 'v@gym.local',
        phone: null,
        role: 'MEMBER',
        password: 'secreta123',
      },
    });
  });

  it('guarda las tarifas del entrenador', async () => {
    render(<AdminUsersPage />);
    fireEvent.click(await row('Laura Test'));
    fireEvent.change(panel().getByLabelText('Valor hora ($ ARS)'), { target: { value: '6000' } });
    fireEvent.click(panel().getByRole('button', { name: 'Guardar perfil de entrenador' }));

    await screen.findByText('Cambios de Laura Test guardados.');
    expect(calls('PUT')[0]![1]).toMatchObject({
      json: { trainerProfile: { hourlyRate: 6000, perStudentRate: 100, specialty: 'Fuerza' } },
    });
  });

  it('exige elegir a quién pasan los alumnos al desactivar un entrenador', async () => {
    render(<AdminUsersPage />);
    fireEvent.click(await row('Laura Test'));
    fireEvent.click(panel().getByRole('switch'));

    const confirm = dialog().getByRole('button', { name: 'Desactivar' }) as HTMLButtonElement;
    expect(confirm.disabled).toBe(true);
    fireEvent.change(dialog().getByLabelText('Reasignar sus 12 alumnos activos a: *'), {
      target: { value: 'diego' },
    });
    fireEvent.click(confirm);

    await screen.findByText('Desactivar cuenta: listo para Laura Test.');
    expect(mockApi).toHaveBeenCalledWith('/admin/users/laura/status', {
      method: 'PATCH',
      json: { status: 'INACTIVE', reassignStudentsTo: 'diego' },
    });
  });

  it('confirma la rotación del QR de un socio', async () => {
    render(<AdminUsersPage />);
    fireEvent.click(await row('Juan Test'));
    fireEvent.click(screen.getByRole('button', { name: 'Forzar rotación de token QR' }));
    expect(calls('POST')).toHaveLength(0);
    fireEvent.click(dialog().getByRole('button', { name: 'Rotar token' }));

    await screen.findByText('Forzar rotación de token QR: listo para Juan Test.');
    expect(calls('POST')[0]![0]).toBe('/admin/members/juan/qr/rotate');
  });

  it('no deja al admin darse de baja ni cambiar su propio rol', async () => {
    render(<AdminUsersPage />);
    fireEvent.click(await row('Admin Test'));

    expect(panel().queryByRole('button', { name: 'Dar de baja' })).toBeNull();
    expect((panel().getByRole('switch') as HTMLButtonElement).disabled).toBe(true);
    expect((panel().getByLabelText('Rol del sistema') as HTMLSelectElement).disabled).toBe(true);
  });
});
