import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { AppNotification } from '@/lib/notifications';

const push = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));

const apiMock = vi.fn();
vi.mock('@/lib/api', () => ({
  api: (...a: unknown[]) => apiMock(...a),
  describeApiError: (_e: unknown, f: string) => f,
}));

const { NotificationsPopover } = await import('@/components/NotificationsPopover');

const make = (id: string, over: Partial<AppNotification> = {}): AppNotification => ({
  id,
  type: 'DUE_SOON',
  title: `Aviso ${id}`,
  body: 'Detalle',
  readAt: null,
  createdAt: new Date().toISOString(),
  ...over,
});

let list: AppNotification[];
const flush = () => act(async () => void (await vi.advanceTimersByTimeAsync(0)));

describe('NotificationsPopover', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    push.mockReset();
    list = [make('a'), make('b', { type: 'ROUTINE_ASSIGNED' }), make('c', { readAt: 'x' })];
    apiMock.mockReset();
    apiMock.mockImplementation((path: string, opts?: { method?: string }) => {
      if (path === '/notifications') return Promise.resolve(list);
      if (opts?.method === 'PATCH') return Promise.resolve({});
      return Promise.reject(new Error('inesperado ' + path));
    });
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('el contador refleja las no leídas reales', async () => {
    render(<NotificationsPopover role="MEMBER" />);
    await flush();
    expect(screen.getByRole('button', { name: 'Avisos: 2 sin leer' })).toBeTruthy();
    expect(screen.getByText('2 avisos')).toBeTruthy();
  });

  it('"Marcar leídos" pone todo en leído y llama a read-all', async () => {
    render(<NotificationsPopover role="MEMBER" />);
    await flush();
    fireEvent.click(screen.getByRole('button', { name: /Avisos: 2 sin leer/ }));
    await flush();
    fireEvent.click(screen.getByRole('button', { name: 'Marcar leídos' }));
    await flush();

    expect(apiMock).toHaveBeenCalledWith('/notifications/read-all', { method: 'PATCH' });
    expect(screen.getByRole('button', { name: /no tenés avisos sin leer/ })).toBeTruthy();
  });

  it('si read-all falla, vuelve al estado anterior y avisa', async () => {
    render(<NotificationsPopover role="MEMBER" />);
    await flush();
    fireEvent.click(screen.getByRole('button', { name: /Avisos: 2 sin leer/ }));
    await flush();
    apiMock.mockImplementation((path: string) =>
      path === '/notifications' ? Promise.resolve(list) : Promise.reject(new Error('x')),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Marcar leídos' }));
    await flush();

    expect(screen.getByRole('alert').textContent).toContain('No se pudieron marcar');
    expect(screen.getByRole('button', { name: /Avisos: 2 sin leer/ })).toBeTruthy();
  });

  it('tocar un aviso lo marca leído y navega al recurso', async () => {
    render(<NotificationsPopover role="MEMBER" />);
    await flush();
    fireEvent.click(screen.getByRole('button', { name: /Avisos: 2 sin leer/ }));
    await flush();
    fireEvent.click(screen.getByText('Aviso b'));
    await flush();

    expect(push).toHaveBeenCalledWith('/member/routines');
    expect(apiMock).toHaveBeenCalledWith('/notifications/b/read', { method: 'PATCH' });
    expect(screen.getByRole('button', { name: 'Avisos: 1 sin leer' })).toBeTruthy();
  });

  it('sin avisos lo dice', async () => {
    list = [];
    render(<NotificationsPopover role="MEMBER" />);
    await flush();
    fireEvent.click(screen.getByRole('button', { name: /Avisos/ }));
    await flush();
    expect(screen.getByText('No tenés avisos por ahora.')).toBeTruthy();
  });

  it('consulta de nuevo cada minuto', async () => {
    render(<NotificationsPopover role="MEMBER" />);
    await flush();
    const before = apiMock.mock.calls.length;
    list = [make('z')];
    await act(async () => void (await vi.advanceTimersByTimeAsync(60_000)));
    expect(apiMock.mock.calls.length).toBeGreaterThan(before);
    expect(screen.getByRole('button', { name: 'Avisos: 1 sin leer' })).toBeTruthy();
  });
});
