import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { MemberWithUnpaid } from '../../../../src/modules/notifications/notifications.repository.js';
import { notificationRepository } from '../../../../src/modules/notifications/notifications.repository.js';
import { notificationService } from '../../../../src/modules/notifications/notifications.service.js';

// Reemplazamos el repository: acá se prueban las reglas, no la base.
vi.mock('../../../../src/modules/notifications/notifications.repository.js', () => ({
  notificationRepository: { findMembersWithUnpaidInvoices: vi.fn(), createMany: vi.fn() },
}));

const BA = 'America/Argentina/Buenos_Aires';
const at = (iso: string) => new Date(iso);

// Domingo 6/12/2026 a las 09:00 en Buenos Aires.
const DEC_6 = at('2026-12-06T12:00:00.000Z');

const LUIS: MemberWithUnpaid = {
  userId: 'luis',
  unpaid: [{ dueDate: '2026-12-26', status: 'PENDING' }],
};
const SOFIA: MemberWithUnpaid = {
  userId: 'sofia',
  unpaid: [{ dueDate: '2026-12-09', status: 'PENDING' }],
};
const MARTIN: MemberWithUnpaid = {
  userId: 'martin',
  unpaid: [{ dueDate: '2026-11-10', status: 'OVERDUE' }],
};
const CARLA: MemberWithUnpaid = {
  userId: 'carla',
  unpaid: [
    { dueDate: '2026-10-10', status: 'OVERDUE' },
    { dueDate: '2026-11-10', status: 'OVERDUE' },
  ],
};

/** Los avisos que el service mandó a guardar en la llamada número `call`. */
function savedNotices(call = 0) {
  const items = vi.mocked(notificationRepository.createMany).mock.calls[call]![0];
  return items.map(({ userId, type, dedupeKey }) => ({ userId, type, dedupeKey }));
}

let stored: Set<string>;

beforeEach(() => {
  vi.clearAllMocks();

  // Base falsa con la restricción única (userId, dedupeKey): ignora los repetidos.
  stored = new Set();
  vi.mocked(notificationRepository.createMany).mockImplementation(async (items) => {
    let created = 0;
    for (const item of items) {
      const key = `${item.userId}|${item.dedupeKey}`;
      if (stored.has(key)) continue;
      stored.add(key);
      created += 1;
    }
    return created;
  });
});

describe('NotificationService.runDailyNoticesJob', () => {
  it('decide el aviso de cada alumno según su situación y omite a los que no corresponde', async () => {
    vi.mocked(notificationRepository.findMembersWithUnpaidInvoices).mockResolvedValue([
      LUIS,
      SOFIA,
      MARTIN,
      CARLA,
    ]);

    const result = await notificationService.runDailyNoticesJob(BA, DEC_6);

    expect(savedNotices()).toEqual([
      { userId: 'sofia', type: 'DUE_SOON', dedupeKey: 'DUE_SOON:2026-12' },
      { userId: 'martin', type: 'DEBT_ONE', dedupeKey: 'DEBT_ONE:2026-12' },
      { userId: 'carla', type: 'ACCESS_BLOCKED', dedupeKey: 'ACCESS_BLOCKED:2026-12' },
    ]);
    expect(result).toEqual({
      date: '2026-12-06',
      period: '2026-12',
      members: 4,
      notices: 3,
      created: 3,
    });
  });

  it('correr el job dos veces el mismo día no duplica avisos', async () => {
    vi.mocked(notificationRepository.findMembersWithUnpaidInvoices).mockResolvedValue([
      SOFIA,
      MARTIN,
      CARLA,
    ]);

    const first = await notificationService.runDailyNoticesJob(BA, DEC_6);
    const second = await notificationService.runDailyNoticesJob(BA, DEC_6);

    expect(first.created).toBe(3);
    expect(second.created).toBe(0);
    expect(second.notices).toBe(3);
    expect(stored.size).toBe(3);
  });

  it('al día siguiente, dentro del mismo mes, tampoco repite el aviso', async () => {
    vi.mocked(notificationRepository.findMembersWithUnpaidInvoices).mockResolvedValue([
      SOFIA,
      MARTIN,
    ]);

    await notificationService.runDailyNoticesJob(BA, DEC_6);
    const nextDay = await notificationService.runDailyNoticesJob(
      BA,
      at('2026-12-07T12:00:00.000Z'),
    );

    expect(nextDay.created).toBe(0);
  });

  it('al mes siguiente, quien sigue debiendo recibe un aviso nuevo', async () => {
    vi.mocked(notificationRepository.findMembersWithUnpaidInvoices).mockResolvedValue([
      MARTIN,
      CARLA,
    ]);

    await notificationService.runDailyNoticesJob(BA, DEC_6);
    const january = await notificationService.runDailyNoticesJob(
      BA,
      at('2027-01-06T12:00:00.000Z'),
    );

    expect(january.period).toBe('2027-01');
    expect(january.created).toBe(2);
    expect(savedNotices(1).map((n) => n.dedupeKey)).toEqual([
      'DEBT_ONE:2027-01',
      'ACCESS_BLOCKED:2027-01',
    ]);
  });

  it('si la deuda se agrava en el mismo mes, recibe también el aviso más grave', async () => {
    vi.mocked(notificationRepository.findMembersWithUnpaidInvoices).mockResolvedValueOnce([
      { userId: 'carla', unpaid: [{ dueDate: '2026-11-10', status: 'OVERDUE' }] },
    ]);
    const first = await notificationService.runDailyNoticesJob(BA, DEC_6);

    vi.mocked(notificationRepository.findMembersWithUnpaidInvoices).mockResolvedValueOnce([CARLA]);
    const second = await notificationService.runDailyNoticesJob(BA, at('2026-12-20T12:00:00.000Z'));

    expect(first.created).toBe(1);
    expect(second.created).toBe(1);
    expect([...stored]).toEqual(['carla|DEBT_ONE:2026-12', 'carla|ACCESS_BLOCKED:2026-12']);
  });

  it('el día y el mes se calculan en la zona del gimnasio, no en UTC', async () => {
    vi.mocked(notificationRepository.findMembersWithUnpaidInvoices).mockResolvedValue([MARTIN]);

    // 01:00 UTC del 1/12 son las 22:00 del 30/11 en Buenos Aires.
    const result = await notificationService.runDailyNoticesJob(BA, at('2026-12-01T01:00:00.000Z'));

    expect(result.date).toBe('2026-11-30');
    expect(result.period).toBe('2026-11');
    expect(savedNotices()[0]!.dedupeKey).toBe('DEBT_ONE:2026-11');
  });

  it('sin alumnos con cuotas sin pagar no crea nada', async () => {
    vi.mocked(notificationRepository.findMembersWithUnpaidInvoices).mockResolvedValue([]);

    const result = await notificationService.runDailyNoticesJob(BA, DEC_6);

    expect(result).toEqual({
      date: '2026-12-06',
      period: '2026-12',
      members: 0,
      notices: 0,
      created: 0,
    });
  });

  it('rechaza una zona horaria inexistente', async () => {
    vi.mocked(notificationRepository.findMembersWithUnpaidInvoices).mockResolvedValue([MARTIN]);

    await expect(notificationService.runDailyNoticesJob('No/Existe', DEC_6)).rejects.toThrow(
      RangeError,
    );
    expect(notificationRepository.createMany).not.toHaveBeenCalled();
  });
});
