import { NotificationChannel, NotificationType } from '@prisma/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SendWebPushOutcome } from '../../../../src/lib/web-push.js';
import type { NotificationRepository } from '../../../../src/modules/notifications/notifications.repository.js';
import { NotificationService } from '../../../../src/modules/notifications/notifications.service.js';
import type {
  PushRepository,
  StoredPushSubscription,
} from '../../../../src/modules/push/push.repository.js';

const USER_ID = '33333333-3333-4333-8333-333333333333';

const subs: StoredPushSubscription[] = [
  {
    id: 'sub-ok',
    userId: USER_ID,
    endpoint: 'https://fcm.googleapis.com/fcm/send/ok',
    keys: { p256dh: 'k1', auth: 'a1' },
  },
  {
    id: 'sub-404',
    userId: USER_ID,
    endpoint: 'https://fcm.googleapis.com/fcm/send/404',
    keys: { p256dh: 'k2', auth: 'a2' },
  },
  {
    id: 'sub-410',
    userId: USER_ID,
    endpoint: 'https://fcm.googleapis.com/fcm/send/410',
    keys: { p256dh: 'k3', auth: 'a3' },
  },
];

describe('NotificationService - canal PUSH', () => {
  let repo: {
    findMembersWithUnpaidInvoices: ReturnType<typeof vi.fn>;
    createMany: ReturnType<typeof vi.fn>;
    existsByChannelAndDedupeKey: ReturnType<typeof vi.fn>;
    recordChannelDelivery: ReturnType<typeof vi.fn>;
  };
  let pushRepo: {
    findByUserId: ReturnType<typeof vi.fn>;
    deleteByIds: ReturnType<typeof vi.fn>;
  };
  let sender: ReturnType<typeof vi.fn>;
  let service: NotificationService;

  beforeEach(() => {
    vi.stubEnv('VAPID_PUBLIC_KEY', 'test-vapid-public-key');
    vi.stubEnv('VAPID_PRIVATE_KEY', 'test-vapid-private-key');

    repo = {
      findMembersWithUnpaidInvoices: vi.fn(),
      createMany: vi.fn(),
      existsByChannelAndDedupeKey: vi.fn().mockResolvedValue(false),
      recordChannelDelivery: vi.fn().mockResolvedValue(undefined),
    };
    pushRepo = {
      findByUserId: vi.fn(),
      deleteByIds: vi.fn().mockResolvedValue(0),
    };
    sender = vi.fn();

    service = new NotificationService(
      repo as unknown as NotificationRepository,
      pushRepo as unknown as PushRepository,
      sender as never,
    );
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('envía push, elimina suscripciones expiradas (404/410) y registra la entrega PUSH', async () => {
    pushRepo.findByUserId.mockResolvedValue(subs);
    sender.mockImplementation(async (target: { endpoint: string }): Promise<SendWebPushOutcome> => {
      if (target.endpoint.endsWith('/ok')) return 'sent';
      return 'expired';
    });

    const summary = await service.sendPush({
      userId: USER_ID,
      type: NotificationType.ROUTINE_ASSIGNED,
      title: 'Nueva rutina asignada',
      body: 'Tu entrenador te asignó Fuerza.',
      dedupeKey: 'ROUTINE_ASSIGNED:r-1',
      url: '/routines/r-1',
    });

    expect(summary).toEqual({
      attempted: 3,
      sent: 1,
      expiredRemoved: 2,
      failed: 0,
    });
    expect(pushRepo.deleteByIds).toHaveBeenCalledWith(['sub-404', 'sub-410']);
    expect(repo.recordChannelDelivery).toHaveBeenCalledWith({
      userId: USER_ID,
      type: NotificationType.ROUTINE_ASSIGNED,
      channel: NotificationChannel.PUSH,
      title: 'Nueva rutina asignada',
      body: 'Tu entrenador te asignó Fuerza.',
      dedupeKey: 'ROUTINE_ASSIGNED:r-1',
    });
  });

  it('no elimina suscripciones cuando el fallo es transitorio y no registra entrega si ninguna llegó', async () => {
    pushRepo.findByUserId.mockResolvedValue([subs[0]!]);
    sender.mockResolvedValue('failed');

    const summary = await service.sendPush({
      userId: USER_ID,
      type: NotificationType.PAYMENT_CONFIRMED,
      title: 'Pago confirmado',
      body: 'Cuota pagada.',
      dedupeKey: 'PAYMENT_CONFIRMED:inv-1',
    });

    expect(summary).toEqual({
      attempted: 1,
      sent: 0,
      expiredRemoved: 0,
      failed: 1,
    });
    expect(pushRepo.deleteByIds).not.toHaveBeenCalled();
    expect(repo.recordChannelDelivery).not.toHaveBeenCalled();
  });

  it('respeta idempotencia por dedupeKey y no reenvía si ya figura en Notification(PUSH)', async () => {
    repo.existsByChannelAndDedupeKey.mockResolvedValue(true);

    const summary = await service.sendPush({
      userId: USER_ID,
      type: NotificationType.DUE_SOON,
      title: 'Tu cuota está por vencer',
      body: 'Vence pronto.',
      dedupeKey: 'DUE_SOON:2026-12',
    });

    expect(summary.attempted).toBe(0);
    expect(pushRepo.findByUserId).not.toHaveBeenCalled();
    expect(sender).not.toHaveBeenCalled();
  });

  it('runDailyNoticesJob despacha también por el canal PUSH para vencimiento y morosidad', async () => {
    repo.findMembersWithUnpaidInvoices.mockResolvedValue([
      {
        userId: USER_ID,
        unpaid: [{ dueDate: '2026-11-10', status: 'OVERDUE' }],
      },
    ]);
    repo.createMany.mockResolvedValue(1);
    pushRepo.findByUserId.mockResolvedValue([subs[0]!]);
    sender.mockResolvedValue('sent');

    await service.runDailyNoticesJob(
      'America/Argentina/Buenos_Aires',
      new Date('2026-12-06T12:00:00.000Z'),
    );

    expect(sender).toHaveBeenCalledWith(
      { endpoint: subs[0]!.endpoint, keys: subs[0]!.keys },
      expect.objectContaining({
        type: 'DEBT_ONE',
        url: '/member/invoices',
      }),
    );
    expect(repo.recordChannelDelivery).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: USER_ID,
        type: 'DEBT_ONE',
        channel: NotificationChannel.PUSH,
        dedupeKey: 'DEBT_ONE:2026-12',
      }),
    );
  });

  it('announce guarda el aviso en la bandeja aunque el usuario no tenga dispositivos', async () => {
    repo.createMany.mockResolvedValue(1);
    pushRepo.findByUserId.mockResolvedValue([]);

    await service.announce({
      userId: USER_ID,
      type: NotificationType.PAYMENT_CONFIRMED,
      title: 'Pago confirmado',
      body: 'Se confirmó tu pago.',
      dedupeKey: 'PAYMENT_CONFIRMED:inv-1',
      url: '/member/invoices',
    });

    expect(repo.createMany).toHaveBeenCalledWith([
      {
        userId: USER_ID,
        type: NotificationType.PAYMENT_CONFIRMED,
        channel: NotificationChannel.IN_APP,
        title: 'Pago confirmado',
        body: 'Se confirmó tu pago.',
        dedupeKey: 'PAYMENT_CONFIRMED:inv-1',
      },
    ]);
  });

  it('announce envía el push aunque falle la bandeja', async () => {
    repo.createMany.mockRejectedValue(new Error('sin base'));
    pushRepo.findByUserId.mockResolvedValue(subs.slice(0, 1));
    sender.mockResolvedValue('sent');

    await service.announce({
      userId: USER_ID,
      type: NotificationType.PAYROLL_PAID,
      title: 'Nómina pagada',
      body: 'Se registró el pago.',
    });

    expect(sender).toHaveBeenCalledTimes(1);
  });
});
