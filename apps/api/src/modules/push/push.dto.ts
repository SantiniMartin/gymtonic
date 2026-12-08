import type { PushSubscription } from '@prisma/client';
import { HttpError } from '../../lib/http-error.js';
import { isNonEmptyString } from '../../lib/validators.js';

export interface PushSubscriptionKeys {
  p256dh: string;
  auth: string;
}

const MAX_ENDPOINT_LENGTH = 2048;
const MAX_KEY_LENGTH = 512;

export function isValidPushEndpoint(value: unknown): value is string {
  if (!isNonEmptyString(value)) return false;
  const trimmed = value.trim();
  if (trimmed.length > MAX_ENDPOINT_LENGTH) return false;

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:') return true;
    if (
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

// ───────────────────────── DTOs de entrada ─────────────────────────

/** POST /api/push/subscribe */
export class SubscribePushDto {
  constructor(
    public readonly endpoint: string,
    public readonly keys: PushSubscriptionKeys,
  ) {}

  static fromBody(body: any): SubscribePushDto {
    const errors: string[] = [];

    if (!isValidPushEndpoint(body?.endpoint)) {
      errors.push('endpoint: debe ser una URL HTTPS válida');
    }

    const keys = body?.keys;
    if (typeof keys !== 'object' || keys === null || Array.isArray(keys)) {
      errors.push('keys: debe incluir las claves p256dh y auth');
    } else {
      if (!isNonEmptyString(keys.p256dh) || keys.p256dh.trim().length > MAX_KEY_LENGTH) {
        errors.push('keys.p256dh: es obligatoria');
      }
      if (!isNonEmptyString(keys.auth) || keys.auth.trim().length > MAX_KEY_LENGTH) {
        errors.push('keys.auth: es obligatoria');
      }
    }

    if (errors.length > 0) throw HttpError.validation(errors);

    return new SubscribePushDto(body.endpoint.trim(), {
      p256dh: keys.p256dh.trim(),
      auth: keys.auth.trim(),
    });
  }
}

/** DELETE /api/push/subscribe */
export class UnsubscribePushDto {
  constructor(public readonly endpoint: string) {}

  static fromBody(body: any): UnsubscribePushDto {
    if (!isValidPushEndpoint(body?.endpoint)) {
      throw HttpError.validation(['endpoint: debe ser una URL HTTPS válida']);
    }
    return new UnsubscribePushDto(body.endpoint.trim());
  }
}

// ───────────────────────── DTOs de salida ──────────────────────────

export class VapidPublicKeyResponseDto {
  constructor(public readonly publicKey: string) {}
}

export class PushSubscriptionResponseDto {
  constructor(
    public readonly id: string,
    public readonly endpoint: string,
    public readonly createdAt: string,
  ) {}

  static fromEntity(entity: PushSubscription): PushSubscriptionResponseDto {
    return new PushSubscriptionResponseDto(
      entity.id,
      entity.endpoint,
      entity.createdAt.toISOString(),
    );
  }
}
