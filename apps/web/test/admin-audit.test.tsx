import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import AdminAuditPage from '@/app/admin/audit/page';
import { api } from '@/lib/api';
import { changes, reason, subject, userIds, type AuditLog } from '@/lib/audit-format';

let search = '';
const replace = vi.fn();
vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace }),
  usePathname: () => '/admin/audit',
  useSearchParams: () => new URLSearchParams(search),
}));
vi.mock('@/lib/use-wide', () => ({ useIsWide: () => true }));
vi.mock('@/lib/api', () => ({
  api: vi.fn(),
  describeApiError: (err: unknown) => (err as Error).message,
}));

const mockApi = vi.mocked(api);

const entry = (patch: Partial<AuditLog>): AuditLog => ({
  id: 'log-1',
  actorId: 'admin-1',
  action: 'USER_ROLE_CHANGED',
  entity: 'User',
  entityId: 'member-1',
  diff: { before: { role: 'MEMBER' }, after: { role: 'TRAINER' } },
  createdAt: '2026-12-07T15:00:00.000Z',
  ...patch,
});

const names: Record<string, string> = { 'admin-1': 'Martín Admin', 'member-1': 'Camila Ruiz' };
const nameOf = (id: string) => names[id] ?? null;

beforeEach(() => {
  search = '';
  replace.mockClear();
  mockApi.mockReset();
  mockApi.mockImplementation((path: string) => {
    if (path.startsWith('/admin/audit-logs')) {
      return Promise.resolve({
        items: [
          entry({}),
          entry({
            id: 'log-2',
            action: 'MEMBERSHIP_PRICE_CREATED',
            entity: 'MembershipPrice',
            entityId: 'price-1',
            diff: { before: null, after: { amount: 30000, validFrom: '2026-12-01' } },
          }),
        ],
        total: 25,
      } as never);
    }
    if (path.startsWith('/admin/users?')) {
      return Promise.resolve({ items: [{ id: 'admin-1', fullName: 'Martín Admin' }] } as never);
    }
    return Promise.resolve({ id: 'member-1', fullName: 'Camila Ruiz' } as never);
  });
});

afterEach(cleanup);

describe('formato de auditoría', () => {
  it('traduce los cambios, incluidos los datos anidados y los alumnos reasignados', () => {
    const log = entry({
      action: 'USER_CREATED',
      diff: {
        after: { firstName: 'Ana', role: 'TRAINER', trainerProfile: { hourlyRate: 5500 } },
        releasedStudents: { studentsCount: 2, reassignedTo: 'member-1' },
      },
    });

    expect(changes(log, nameOf)).toEqual([
      { label: 'Nombre', after: 'Ana' },
      { label: 'Rol', after: 'Entrenador' },
      { label: 'Valor hora', after: expect.stringMatching(/5\.500/) },
      { label: 'Alumnos del entrenador', after: '2 reasignados a Camila Ruiz' },
    ]);
    expect(userIds(log)).toContain('member-1');
    // Usuario eliminado: queda el nombre guardado en el registro.
    expect(subject(log, () => null)).toBe('Ana');
  });

  it('muestra el motivo aparte y los registros sin antes/después', () => {
    const shift = entry({
      action: 'SHIFT_CORRECTED',
      entity: 'TrainerShift',
      diff: {
        trainerId: 'member-1',
        before: { durationMinutes: null },
        after: { durationMinutes: 255 },
        note: 'Olvidó fichar',
      },
    });
    expect(reason(shift)).toBe('Olvidó fichar');
    expect(changes(shift, nameOf)).toContainEqual({
      label: 'Duración',
      before: '—',
      after: '4h 15m',
    });
    expect(subject(shift, nameOf)).toMatch(/^Camila Ruiz · Turno/);

    const job = entry({ entity: 'Invoice', diff: { period: '2026-12', createdCount: 3 } });
    expect(changes(job, nameOf)).toEqual([
      { label: 'Período', after: 'Diciembre 2026' },
      { label: 'Cuotas emitidas', after: '3' },
    ]);
  });
});

describe('AdminAuditPage', () => {
  it('lista en español, muestra el detalle sin JSON y pagina por la URL', async () => {
    const { container } = render(<AdminAuditPage />);

    const list = await screen.findByRole('list', { name: 'Movimientos' });
    await vi.waitFor(() => expect(within(list).getByText('Camila Ruiz')).toBeTruthy());
    const detail = screen.getByRole('list', { name: 'Cambios aplicados' });
    expect(within(detail).getByText('Socio')).toBeTruthy();
    expect(within(detail).getByText('Entrenador')).toBeTruthy();
    expect(container.textContent).not.toMatch(/[{}]|MEMBER|ROLE_CHANGED/);

    fireEvent.click(within(list).getByText('Actualización de tarifa'));
    expect(screen.getByText('Vigente desde')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Página siguiente' }));
    expect(replace).toHaveBeenCalledWith('/admin/audit?page=2', { scroll: false });
  });

  it('manda los filtros de la URL al API y la búsqueda filtra la página', async () => {
    search = 'entity=User&actorId=admin-1&from=2026-12-01&page=2';
    render(<AdminAuditPage />);
    await screen.findByRole('list', { name: 'Movimientos' });

    const path = mockApi.mock.calls.map(([p]) => p).find((p) => p.startsWith('/admin/audit-logs'))!;
    const sent = new URL(path, 'http://x').searchParams;
    expect(Object.fromEntries(sent)).toEqual({
      page: '2',
      pageSize: '10',
      entity: 'User',
      actorId: 'admin-1',
      from: new Date('2026-12-01T00:00:00.000').toISOString(),
    });

    fireEvent.change(screen.getByLabelText('Buscar en esta página'), {
      target: { value: 'tarifa' },
    });
    const list = screen.getByRole('list', { name: 'Movimientos' });
    expect(within(list).getAllByRole('button')).toHaveLength(1);
  });
});
