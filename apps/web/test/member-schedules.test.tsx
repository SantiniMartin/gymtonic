import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import MemberSchedulesPage from '@/app/member/schedules/page';
import { SidebarTrainer } from '@/components/member/SidebarTrainer';
import { api, type ApiOptions } from '@/lib/api';
import { planSummary, weekLabel } from '@/lib/member-trainer';

vi.mock('@/lib/api', () => ({
  api: vi.fn(),
  describeApiError: (err: unknown) => (err as Error).message,
}));

const mockApi = vi.mocked(api);

const hours = (days: number[], startTime: string, endTime: string) =>
  days.map((dayOfWeek) => ({ dayOfWeek, startTime, endTime }));

const laura = {
  id: 'laura',
  fullName: 'Laura Gómez',
  specialty: 'Fuerza',
  bio: null,
  availability: hours([1, 2, 3, 4, 5], '16:00', '21:00'),
};
const diego = {
  id: 'diego',
  fullName: 'Diego Ruiz',
  specialty: 'Funcional',
  bio: null,
  availability: hours([1], '08:00', '12:00'),
};

let trainer = laura;
const slots = [{ id: 's1', dayOfWeek: 1, startTime: '18:00', endTime: '19:30' }];

const sent = (method: string) =>
  mockApi.mock.calls.filter(([, o]) => (o as ApiOptions | undefined)?.method === method);

beforeEach(() => {
  trainer = laura;
  mockApi.mockReset();
  mockApi.mockImplementation((path: string, options?: ApiOptions) => {
    if (path === '/me/trainer') {
      trainer = diego;
      return Promise.resolve(diego as never);
    }
    if (options?.method) return Promise.resolve({} as never);
    if (path === '/me/onboarding') {
      return Promise.resolve({ trainer, schedules: slots } as never);
    }
    if (path === '/me/routines') {
      return Promise.resolve([{ days: [{ dayOfWeek: 1, title: 'Piernas' }] }] as never);
    }
    return Promise.resolve({ items: [diego, laura] } as never);
  });
});

afterEach(cleanup);

const list = (name: string) => within(screen.getByRole('list', { name }));

describe('resúmenes', () => {
  it('arma el texto del menú y la semana', () => {
    expect(planSummary(hours([3, 1], '18:00', '19:00'))).toBe('Lun · Mié · 18:00 hs');
    expect(planSummary([])).toBe('Sin horarios cargados');
    expect(weekLabel(new Date(2026, 11, 13))).toBe('7 de diciembre');
  });
});

describe('MemberSchedulesPage', () => {
  it('muestra la agenda y el entrenador actual primero con su compatibilidad', async () => {
    render(<MemberSchedulesPage />);
    await screen.findByRole('list', { name: 'Agenda semanal' });

    expect(list('Agenda semanal').getByText('18:00 – 19:30')).toBeTruthy();
    expect(list('Agenda semanal').getByText('Piernas')).toBeTruthy();
    expect(screen.getByText('1 franja activa · 1 h 30 min de entrenamiento semanal')).toBeTruthy();
    const cards = list('Entrenadores').getAllByRole('listitem');
    expect(cards[0]!.textContent).toContain('TU ENTRENADOR ACTUAL');
    expect(cards[0]!.textContent).toContain('100% compatible');
    expect(cards[1]!.textContent).toContain('0% compatible');
  });

  it('edita una franja con PUT', async () => {
    render(<MemberSchedulesPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Editar franja del Lunes 18:00' }));
    const dialog = within(screen.getByRole('dialog'));
    expect(dialog.getByText(/Compatible con Prof. Laura Gómez/)).toBeTruthy();
    fireEvent.change(dialog.getByLabelText('Hora de fin'), { target: { value: '20:00' } });
    fireEvent.click(dialog.getByRole('button', { name: 'Guardar horario' }));

    await screen.findByText('Horario actualizado.');
    expect(sent('PUT')[0]).toEqual([
      '/me/schedules/s1',
      { method: 'PUT', json: { dayOfWeek: 1, startTime: '18:00', endTime: '20:00' } },
    ]);
  });

  it('no permite agregar una franja superpuesta', async () => {
    render(<MemberSchedulesPage />);
    await screen.findByRole('list', { name: 'Agenda semanal' });
    fireEvent.click(screen.getByRole('button', { name: '+ Agregar horario' }));
    const dialog = within(screen.getByRole('dialog'));
    // El lunes está ocupado: propone el martes, sin error.
    expect(dialog.queryByText(/Se superpone/)).toBeNull();
    fireEvent.change(dialog.getByLabelText(/Día de la semana/), { target: { value: '1' } });

    expect(dialog.getByText(/Se superpone/)).toBeTruthy();
    fireEvent.click(dialog.getByRole('button', { name: 'Guardar horario' }));
    expect(sent('POST')).toHaveLength(0);
  });

  it('quita una franja con confirmación', async () => {
    render(<MemberSchedulesPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Quitar franja del Lunes 18:00' }));
    expect(sent('DELETE')).toHaveLength(0);
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Quitar' }));

    await screen.findByText('Horario eliminado.');
    expect(sent('DELETE')[0]![0]).toBe('/me/schedules/s1');
  });

  it('cambia de entrenador avisando de las rutinas y actualiza el menú', async () => {
    render(
      <>
        <SidebarTrainer />
        <MemberSchedulesPage />
      </>,
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Elegir a Prof. Diego Ruiz' }));
    const dialog = within(screen.getByRole('dialog'));
    expect(dialog.getByText(/quedan inactivas/)).toBeTruthy();
    fireEvent.click(dialog.getByRole('button', { name: 'Cambiar entrenador' }));

    await screen.findByText('Ahora entrenás con Prof. Diego Ruiz.');
    expect(sent('PUT')[0]![1]).toMatchObject({ json: { trainerId: 'diego' } });
    await vi.waitFor(() =>
      expect(screen.getByText('TU ENTRENADOR').parentElement!.textContent).toContain('Diego Ruiz'),
    );
  });
});
