import { describe, expect, it } from 'vitest';
import { HttpError } from '../../../../src/lib/http-error.js';
import {
  PushSubscriptionResponseDto,
  SubscribePushDto,
  UnsubscribePushDto,
} from '../../../../src/modules/push/push.dto.js';

describe('SubscribePushDto', () => {
  it('acepta un endpoint HTTPS válido con claves p256dh y auth', () => {
    const dto = SubscribePushDto.fromBody({
      endpoint: '  https://fcm.googleapis.com/fcm/send/abc123  ',
      expirationTime: null,
      keys: {
        p256dh: '  BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQ= ',
        auth: ' tBHItJI5svbpez7KI4CCXg== ',
      },
    });

    expect(dto.endpoint).toBe('https://fcm.googleapis.com/fcm/send/abc123');
    expect(dto.keys).toEqual({
      p256dh: 'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQ=',
      auth: 'tBHItJI5svbpez7KI4CCXg==',
    });
  });

  it('rechaza endpoints HTTP que no sean localhost y acumula todos los errores', () => {
    try {
      SubscribePushDto.fromBody({
        endpoint: 'http://inseguro.example.com/push',
        keys: { p256dh: '', auth: '   ' },
      });
      expect.fail('debería lanzar');
    } catch (err) {
      expect(err).toBeInstanceOf(HttpError);
      expect((err as HttpError).status).toBe(400);
      expect((err as HttpError).details).toEqual([
        'endpoint: debe ser una URL HTTPS válida',
        'keys.p256dh: es obligatoria',
        'keys.auth: es obligatoria',
      ]);
    }
  });

  it('rechaza cuando falta el objeto keys completo', () => {
    expect(() =>
      SubscribePushDto.fromBody({
        endpoint: 'https://fcm.googleapis.com/fcm/send/abc123',
      }),
    ).toThrow(HttpError);
  });
});

describe('UnsubscribePushDto', () => {
  it('valida el endpoint a desuscribir', () => {
    const dto = UnsubscribePushDto.fromBody({
      endpoint: 'https://updates.push.services.mozilla.com/wpush/v2/token',
    });
    expect(dto.endpoint).toBe('https://updates.push.services.mozilla.com/wpush/v2/token');

    expect(() => UnsubscribePushDto.fromBody({ endpoint: 'no-es-url' })).toThrow(HttpError);
  });
});

describe('PushSubscriptionResponseDto', () => {
  it('no expone keys ni userId en la respuesta', () => {
    const dto = PushSubscriptionResponseDto.fromEntity({
      id: '11111111-1111-4111-8111-111111111111',
      userId: '22222222-2222-4222-8222-222222222222',
      endpoint: 'https://fcm.googleapis.com/fcm/send/abc123',
      keys: { p256dh: 'secreto', auth: 'secreto' },
      createdAt: new Date('2026-12-07T15:00:00.000Z'),
    });

    expect(dto).toEqual({
      id: '11111111-1111-4111-8111-111111111111',
      endpoint: 'https://fcm.googleapis.com/fcm/send/abc123',
      createdAt: '2026-12-07T15:00:00.000Z',
    });
  });
});
