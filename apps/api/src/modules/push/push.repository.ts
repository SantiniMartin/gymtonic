import type { PushSubscription } from '@prisma/client';
import { prisma } from '../../db/prisma.js';
import { isNonEmptyString } from '../../lib/validators.js';
import type { PushSubscriptionKeys } from './push.dto.js';

export interface StoredPushSubscription {
  id: string;
  userId: string;
  endpoint: string;
  keys: PushSubscriptionKeys;
}

function parseKeys(raw: unknown): PushSubscriptionKeys | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null;
  const record = raw as Record<string, unknown>;
  if (!isNonEmptyString(record.p256dh) || !isNonEmptyString(record.auth)) return null;
  return { p256dh: record.p256dh, auth: record.auth };
}

export class PushRepository {
  /**
   * Crea o actualiza una suscripción por su `endpoint` único.
   * Si el navegador ya estaba registrado, reasigna `userId` y refresca sus `keys`.
   */
  upsertSubscription(data: {
    userId: string;
    endpoint: string;
    keys: PushSubscriptionKeys;
  }): Promise<PushSubscription> {
    return prisma.pushSubscription.upsert({
      where: { endpoint: data.endpoint },
      create: {
        userId: data.userId,
        endpoint: data.endpoint,
        keys: { p256dh: data.keys.p256dh, auth: data.keys.auth },
      },
      update: {
        userId: data.userId,
        keys: { p256dh: data.keys.p256dh, auth: data.keys.auth },
      },
    });
  }

  /** Elimina la suscripción solo si pertenece al usuario autenticado. */
  async deleteByUserAndEndpoint(userId: string, endpoint: string): Promise<number> {
    const result = await prisma.pushSubscription.deleteMany({
      where: { userId, endpoint },
    });
    return result.count;
  }

  /** Devuelve todas las suscripciones válidas de un usuario para despachar notificaciones. */
  async findByUserId(userId: string): Promise<StoredPushSubscription[]> {
    const rows = await prisma.pushSubscription.findMany({
      where: { userId },
      orderBy: { createdAt: 'asc' },
    });

    const valid: StoredPushSubscription[] = [];
    for (const row of rows) {
      const keys = parseKeys(row.keys);
      if (!keys) continue;
      valid.push({
        id: row.id,
        userId: row.userId,
        endpoint: row.endpoint,
        keys,
      });
    }
    return valid;
  }

  /** Elimina suscripciones inválidas o expiradas (por ejemplo, respuestas 404 / 410). */
  async deleteByIds(ids: string[]): Promise<number> {
    if (ids.length === 0) return 0;
    const result = await prisma.pushSubscription.deleteMany({
      where: { id: { in: ids } },
    });
    return result.count;
  }
}

export const pushRepository = new PushRepository();
