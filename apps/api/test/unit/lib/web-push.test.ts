import { NotificationType } from '@prisma/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import webPush from 'web-push';
import {
  getVapidConfig,
  isWebPushConfigured,
  sendWebPushNotification,
} from '../../../src/lib/web-push.js';

vi.mock('web-push', () => ({
  default: {
    sendNotification: vi.fn(),
  },
}));

const target = {
  endpoint: 'https://fcm.googleapis.com/fcm/send/sub-123',
  keys: { p256dh: 'p256dh-key', auth: 'auth-key' },
};

const payload = {
  type: NotificationType.PAYMENT_CONFIRMED,
  title: 'Pago confirmado',
  body: 'Se acreditó tu cuota.',
  url: '/billing',
  timestamp: '2026-12-07T12:00:00.000Z',
};

describe('web-push helper', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('devuelve unconfigured cuando faltan claves VAPID', async () => {
    vi.stubEnv('VAPID_PUBLIC_KEY', '');
    vi.stubEnv('VAPID_PRIVATE_KEY', '');

    expect(getVapidConfig()).toBeNull();
    expect(isWebPushConfigured()).toBe(false);

    const outcome = await sendWebPushNotification(target, payload);
    expect(outcome).toBe('unconfigured');
    expect(webPush.sendNotification).not.toHaveBeenCalled();
  });

  it('envía la notificación firmada con VAPID y devuelve sent', async () => {
    vi.stubEnv('VAPID_PUBLIC_KEY', 'public-vapid-test-key');
    vi.stubEnv('VAPID_PRIVATE_KEY', 'private-vapid-test-key');
    vi.stubEnv('VAPID_SUBJECT', 'mailto:test@gymtonic.local');
    vi.mocked(webPush.sendNotification).mockResolvedValue({} as never);

    const outcome = await sendWebPushNotification(target, payload);

    expect(outcome).toBe('sent');
    expect(webPush.sendNotification).toHaveBeenCalledWith(
      target,
      JSON.stringify(payload),
      expect.objectContaining({
        vapidDetails: {
          subject: 'mailto:test@gymtonic.local',
          publicKey: 'public-vapid-test-key',
          privateKey: 'private-vapid-test-key',
        },
      }),
    );
  });

  it.each([404, 410])(
    'devuelve expired cuando el servicio push responde %i',
    async (statusCode) => {
      vi.stubEnv('VAPID_PUBLIC_KEY', 'public-vapid-test-key');
      vi.stubEnv('VAPID_PRIVATE_KEY', 'private-vapid-test-key');
      vi.mocked(webPush.sendNotification).mockRejectedValue(
        Object.assign(new Error('Gone'), { statusCode }),
      );

      const outcome = await sendWebPushNotification(target, payload);

      expect(outcome).toBe('expired');
    },
  );

  it('devuelve failed sin propagar excepción ante un error 500 o de red', async () => {
    vi.stubEnv('VAPID_PUBLIC_KEY', 'public-vapid-test-key');
    vi.stubEnv('VAPID_PRIVATE_KEY', 'private-vapid-test-key');
    vi.mocked(webPush.sendNotification).mockRejectedValue(
      Object.assign(new Error('Internal push gateway error'), { statusCode: 500 }),
    );

    const outcome = await sendWebPushNotification(target, payload);

    expect(outcome).toBe('failed');
  });
});
