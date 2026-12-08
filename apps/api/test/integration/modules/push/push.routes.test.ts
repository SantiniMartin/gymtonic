import crypto from 'node:crypto';
import { NotificationType, type PushSubscription, type Role } from '@prisma/client';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import webPush from 'web-push';
import { createApp } from '../../../../src/app.js';
import { signAccessToken } from '../../../../src/lib/jwt.js';
import { notificationService } from '../../../../src/modules/notifications/notifications.service.js';
import type { PushSubscriptionKeys } from '../../../../src/modules/push/push.dto.js';

const subscriptionsStore = new Map<string, PushSubscription>();
const sentChannelKeys = new Set<string>();

vi.mock('web-push', () => ({
  default: {
    sendNotification: vi.fn(),
  },
}));

vi.mock('../../../../src/modules/push/push.repository.js', () => ({
  pushRepository: {
    upsertSubscription: vi.fn(
      async (data: { userId: string; endpoint: string; keys: PushSubscriptionKeys }) => {
        for (const existing of subscriptionsStore.values()) {
          if (existing.endpoint === data.endpoint) {
            const updated: PushSubscription = {
              ...existing,
              userId: data.userId,
              keys: { p256dh: data.keys.p256dh, auth: data.keys.auth },
            };
            subscriptionsStore.set(updated.id, updated);
            return updated;
          }
        }
        const created: PushSubscription = {
          id: crypto.randomUUID(),
          userId: data.userId,
          endpoint: data.endpoint,
          keys: { p256dh: data.keys.p256dh, auth: data.keys.auth },
          createdAt: new Date('2026-12-07T15:00:00.000Z'),
        };
        subscriptionsStore.set(created.id, created);
        return created;
      },
    ),
    deleteByUserAndEndpoint: vi.fn(async (userId: string, endpoint: string) => {
      let deleted = 0;
      for (const [id, sub] of subscriptionsStore.entries()) {
        if (sub.userId === userId && sub.endpoint === endpoint) {
          subscriptionsStore.delete(id);
          deleted += 1;
        }
      }
      return deleted;
    }),
    findByUserId: vi.fn(async (userId: string) => {
      const result = [];
      for (const sub of subscriptionsStore.values()) {
        if (sub.userId === userId) {
          result.push({
            id: sub.id,
            userId: sub.userId,
            endpoint: sub.endpoint,
            keys: sub.keys as unknown as PushSubscriptionKeys,
          });
        }
      }
      return result;
    }),
    deleteByIds: vi.fn(async (ids: string[]) => {
      let deleted = 0;
      for (const id of ids) {
        if (subscriptionsStore.delete(id)) deleted += 1;
      }
      return deleted;
    }),
  },
}));

vi.mock('../../../../src/modules/notifications/notifications.repository.js', () => ({
  notificationRepository: {
    existsByChannelAndDedupeKey: vi.fn(
      async (params: { userId: string; channel: string; dedupeKey: string }) =>
        sentChannelKeys.has(`${params.userId}|${params.channel}|${params.dedupeKey}`),
    ),
    recordChannelDelivery: vi.fn(
      async (data: { userId: string; channel: string; dedupeKey?: string }) => {
        if (data.dedupeKey) {
          sentChannelKeys.add(`${data.userId}|${data.channel}|${data.dedupeKey}`);
        }
      },
    ),
  },
}));

const MEMBER_ID = '11111111-1111-4111-8111-111111111111';
const OTHER_USER_ID = '22222222-2222-4222-8222-222222222222';
const VAPID_PUB =
  'BMg7MvGCdG-4nI9Puj8-vh0CAyyOWeRJLtBBV3SG_-Vh2ro3xTGOR2l9q8HNuoeC4JLfSHNzqz5gYsBl1QpYYEA';
const VAPID_PRIV = 'BwM7Q6_upIC6HeW9PiV8hopCrlhGfsSebt49FW0TwdA';

function bearer(userId = MEMBER_ID, role: Role = 'MEMBER'): string {
  return `Bearer ${signAccessToken({ id: userId, role })}`;
}

const validSubscription = {
  endpoint: 'https://fcm.googleapis.com/fcm/send/chrome-android-1',
  keys: {
    p256dh: 'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQ=',
    auth: 'tBHItJI5svbpez7KI4CCXg==',
  },
};

const app = createApp();

beforeEach(() => {
  vi.clearAllMocks();
  subscriptionsStore.clear();
  sentChannelKeys.clear();
  vi.stubEnv('VAPID_PUBLIC_KEY', VAPID_PUB);
  vi.stubEnv('VAPID_PRIVATE_KEY', VAPID_PRIV);
  vi.stubEnv('VAPID_SUBJECT', 'mailto:no-reply@gymtonic.local');
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('GET /api/push/vapid-public-key', () => {
  it('devuelve la clave pública VAPID configurada', async () => {
    const res = await request(app).get('/api/push/vapid-public-key');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ publicKey: VAPID_PUB });
  });

  it('responde 503 cuando VAPID no está configurado en el servidor', async () => {
    vi.stubEnv('VAPID_PUBLIC_KEY', '');
    vi.stubEnv('VAPID_PRIVATE_KEY', '');

    const res = await request(app).get('/api/push/vapid-public-key');

    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe('SERVICE_UNAVAILABLE');
  });
});

describe('POST y DELETE /api/push/subscribe', () => {
  it('requiere autenticación (401 sin token)', async () => {
    const postRes = await request(app).post('/api/push/subscribe').send(validSubscription);
    expect(postRes.status).toBe(401);

    const delRes = await request(app)
      .delete('/api/push/subscribe')
      .send({ endpoint: validSubscription.endpoint });
    expect(delRes.status).toBe(401);
  });

  it('responde 400 cuando la suscripción es inválida', async () => {
    const res = await request(app)
      .post('/api/push/subscribe')
      .set('Authorization', bearer())
      .send({ endpoint: 'invalido', keys: {} });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('guarda la suscripción con upsert por endpoint y permite desuscribirse sin afectar a otros usuarios', async () => {
    const createRes = await request(app)
      .post('/api/push/subscribe')
      .set('Authorization', bearer(MEMBER_ID))
      .send(validSubscription);

    expect(createRes.status).toBe(201);
    expect(createRes.body.endpoint).toBe(validSubscription.endpoint);
    expect(subscriptionsStore.size).toBe(1);

    // Re-suscribir el mismo endpoint actualiza sin duplicar filas
    const updateRes = await request(app)
      .post('/api/push/subscribe')
      .set('Authorization', bearer(MEMBER_ID))
      .send({
        endpoint: validSubscription.endpoint,
        keys: { p256dh: 'nueva-p256dh', auth: 'nueva-auth' },
      });

    expect(updateRes.status).toBe(201);
    expect(subscriptionsStore.size).toBe(1);

    // Otro usuario no puede borrar un endpoint que no le pertenece
    const otherDelete = await request(app)
      .delete('/api/push/subscribe')
      .set('Authorization', bearer(OTHER_USER_ID))
      .send({ endpoint: validSubscription.endpoint });

    expect(otherDelete.status).toBe(204);
    expect(subscriptionsStore.size).toBe(1);

    // El dueño sí elimina su suscripción
    const ownDelete = await request(app)
      .delete('/api/push/subscribe')
      .set('Authorization', bearer(MEMBER_ID))
      .send({ endpoint: validSubscription.endpoint });

    expect(ownDelete.status).toBe(204);
    expect(subscriptionsStore.size).toBe(0);
  });

  it('envía notificación Web Push a suscripciones activas y limpia las que devuelven 404/410', async () => {
    const staleEndpoint = 'https://fcm.googleapis.com/fcm/send/stale-410';

    await request(app)
      .post('/api/push/subscribe')
      .set('Authorization', bearer(MEMBER_ID))
      .send(validSubscription);

    await request(app)
      .post('/api/push/subscribe')
      .set('Authorization', bearer(MEMBER_ID))
      .send({ ...validSubscription, endpoint: staleEndpoint });

    expect(subscriptionsStore.size).toBe(2);

    vi.mocked(webPush.sendNotification).mockImplementation(async (sub: { endpoint: string }) => {
      if (sub.endpoint === staleEndpoint) {
        throw Object.assign(new Error('Subscription expired'), { statusCode: 410 });
      }
      return {} as never;
    });

    const summary = await notificationService.sendPush({
      userId: MEMBER_ID,
      type: NotificationType.PAYMENT_CONFIRMED,
      title: 'Pago confirmado',
      body: 'Se confirmó el pago de tu cuota 2026-12.',
      dedupeKey: 'PAYMENT_CONFIRMED:inv-123',
      url: '/billing',
    });

    expect(summary).toEqual({
      attempted: 2,
      sent: 1,
      expiredRemoved: 1,
      failed: 0,
    });
    // La suscripción 410 fue eliminada y la activa permanece
    expect(subscriptionsStore.size).toBe(1);
    expect([...subscriptionsStore.values()][0]!.endpoint).toBe(validSubscription.endpoint);
  });
});
