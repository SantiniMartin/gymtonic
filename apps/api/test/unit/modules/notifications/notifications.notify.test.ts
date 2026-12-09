import { NotificationChannel } from '@prisma/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  NotificationRepository,
  NotificationToCreate,
} from '../../../../src/modules/notifications/notifications.repository.js';
import { NotificationService } from '../../../../src/modules/notifications/notifications.service.js';

const { IN_APP, EMAIL } = NotificationChannel;

interface Contact {
  email: string;
  firstName: string;
}

let contact: Contact | null;
let stored: Set<string>;

/** Repository falso con la restricción única (userId, channel, dedupeKey) de la base. */
function createFakeRepo() {
  const keyOf = (userId: string, channel: NotificationChannel, dedupeKey: string) =>
    `${userId}|${channel}|${dedupeKey}`;

  return {
    createMany: vi.fn(async (items: NotificationToCreate[]) => {
      let created = 0;
      for (const item of items) {
        if (item.dedupeKey) {
          const key = keyOf(item.userId, item.channel ?? IN_APP, item.dedupeKey);
          if (stored.has(key)) continue;
          stored.add(key);
        }
        created += 1;
      }
      return created;
    }),
    existsByChannelAndDedupeKey: vi.fn(
      async (p: { userId: string; channel: NotificationChannel; dedupeKey: string }) =>
        stored.has(keyOf(p.userId, p.channel, p.dedupeKey)),
    ),
    recordChannelDelivery: vi.fn(
      async (d: { userId: string; channel: NotificationChannel; dedupeKey?: string }) => {
        if (d.dedupeKey) stored.add(keyOf(d.userId, d.channel, d.dedupeKey));
      },
    ),
    findContactById: vi.fn(async () => contact),
  };
}

let repo: ReturnType<typeof createFakeRepo>;
let enqueueEmail: ReturnType<typeof vi.fn>;
let service: NotificationService;

beforeEach(() => {
  contact = { email: 'sofia@gymtonic.local', firstName: 'Sofía' };
  stored = new Set();
  repo = createFakeRepo();
  enqueueEmail = vi.fn(async () => undefined);
  service = new NotificationService(
    repo as unknown as NotificationRepository,
    undefined,
    undefined,
    enqueueEmail as never,
  );
});

describe('NotificationService.notify', () => {
  it('guarda el aviso in-app y encola el email con el texto de la plantilla', async () => {
    const result = await service.notify('u1', 'DUE_SOON', { dueDate: '15/12' }, [IN_APP, EMAIL], {
      dedupeKey: 'DUE_SOON:2026-12',
    });

    expect(result).toEqual({ inApp: true, email: true, push: false });

    expect(repo.createMany).toHaveBeenCalledWith([
      {
        userId: 'u1',
        type: 'DUE_SOON',
        channel: IN_APP,
        title: 'Tu cuota está por vencer',
        body: 'Tu cuota vence el 15/12.',
        dedupeKey: 'DUE_SOON:2026-12',
      },
    ]);

    expect(enqueueEmail).toHaveBeenCalledTimes(1);
    const [jobKey, data] = enqueueEmail.mock.calls[0]!;
    expect(jobKey).toBe('u1-DUE_SOON-DUE_SOON:2026-12');
    expect(data.to).toBe('sofia@gymtonic.local');
    expect(data.subject).toBe('Tu cuota está por vencer · Gym Tonic');
    expect(data.text).toContain('Hola Sofía,');
    expect(data.text).toContain('Tu cuota vence el 15/12.');
  });

  it('la misma notificación con igual dedupeKey no se envía dos veces', async () => {
    const send = () =>
      service.notify(
        'u1',
        'PAYMENT_CONFIRMED',
        { period: '2026-12', amount: '$25.000' },
        [IN_APP, EMAIL],
        {
          dedupeKey: 'PAYMENT_CONFIRMED:inv-1',
        },
      );

    const first = await send();
    const second = await send();

    expect(first).toEqual({ inApp: true, email: true, push: false });
    expect(second).toEqual({ inApp: false, email: false, push: false });
    expect(enqueueEmail).toHaveBeenCalledTimes(1);
    expect(stored.size).toBe(2); // un registro por canal: IN_APP y EMAIL
  });

  it('con dedupeKey distinto, la segunda notificación sí se envía', async () => {
    await service.notify(
      'u1',
      'PAYROLL_PAID',
      { period: '2026-11', amount: '$100' },
      [IN_APP, EMAIL],
      {
        dedupeKey: 'PAYROLL_PAID:2026-11',
      },
    );
    const second = await service.notify(
      'u1',
      'PAYROLL_PAID',
      { period: '2026-12', amount: '$100' },
      [IN_APP, EMAIL],
      { dedupeKey: 'PAYROLL_PAID:2026-12' },
    );

    expect(second).toEqual({ inApp: true, email: true, push: false });
    expect(enqueueEmail).toHaveBeenCalledTimes(2);
  });

  it('el mismo dedupeKey en otro usuario no se considera repetido', async () => {
    const options = { dedupeKey: 'ACCESS_BLOCKED:2026-12' };
    await service.notify('u1', 'ACCESS_BLOCKED', {}, [IN_APP, EMAIL], options);
    const other = await service.notify('u2', 'ACCESS_BLOCKED', {}, [IN_APP, EMAIL], options);

    expect(other).toEqual({ inApp: true, email: true, push: false });
    expect(enqueueEmail).toHaveBeenCalledTimes(2);
  });

  it('sin dedupeKey no deduplica: cada llamada envía y usa un jobKey distinto', async () => {
    await service.notify('u1', 'DEBT_ONE', {}, [EMAIL]);
    await service.notify('u1', 'DEBT_ONE', {}, [EMAIL]);

    expect(enqueueEmail).toHaveBeenCalledTimes(2);
    expect(enqueueEmail.mock.calls[0]![0]).not.toBe(enqueueEmail.mock.calls[1]![0]);
  });

  it('solo usa los canales pedidos', async () => {
    const result = await service.notify('u1', 'DEBT_ONE', {}, [IN_APP]);

    expect(result).toEqual({ inApp: true, email: false, push: false });
    expect(repo.findContactById).not.toHaveBeenCalled();
    expect(enqueueEmail).not.toHaveBeenCalled();
  });

  it('si el usuario no existe o está inactivo, no manda email pero sí guarda el aviso in-app', async () => {
    contact = null;

    const result = await service.notify('u1', 'DEBT_ONE', {}, [IN_APP, EMAIL]);

    expect(result).toEqual({ inApp: true, email: false, push: false });
    expect(enqueueEmail).not.toHaveBeenCalled();
  });

  it('si falla el encolado, no lanza, no marca el email como enviado y se puede reintentar', async () => {
    enqueueEmail.mockRejectedValueOnce(new Error('Redis caído'));
    const options = { dedupeKey: 'DEBT_ONE:2026-12' };

    const failed = await service.notify('u1', 'DEBT_ONE', {}, [EMAIL], options);
    const retry = await service.notify('u1', 'DEBT_ONE', {}, [EMAIL], options);

    expect(failed.email).toBe(false);
    expect(retry.email).toBe(true);
    expect(enqueueEmail).toHaveBeenCalledTimes(2);
  });

  it('escapa el HTML del nombre en el email', async () => {
    contact = { email: 'x@gymtonic.local', firstName: '<b>Ana</b>' };

    await service.notify('u1', 'DEBT_ONE', {}, [EMAIL]);

    const data = enqueueEmail.mock.calls[0]![1];
    expect(data.html).toContain('&lt;b&gt;Ana&lt;/b&gt;');
    expect(data.html).not.toContain('<b>Ana</b>');
  });
});
