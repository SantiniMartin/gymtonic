import { NotificationChannel, type NotificationType } from '@prisma/client';
import { localDateKey, localPeriod } from '../../lib/gym-time.js';
import { logger } from '../../lib/logger.js';
import { isWebPushConfigured, sendWebPushNotification } from '../../lib/web-push.js';
import { pushRepository, type PushRepository } from '../push/push.repository.js';
import { noticeFor } from './notices.js';
import {
  notificationRepository,
  type NotificationRepository,
  type NotificationToCreate,
} from './notifications.repository.js';

export interface DailyNoticesResult {
  /** Día local del gimnasio para el que se evaluó, "YYYY-MM-DD". */
  date: string;
  /** Mes local del gimnasio usado en el dedupeKey, "YYYY-MM". */
  period: string;
  /** Alumnos activos con al menos una cuota sin pagar. */
  members: number;
  /** Avisos que correspondían según la situación de cada alumno. */
  notices: number;
  /** Avisos realmente creados (los ya enviados este mes se ignoran). */
  created: number;
}

export interface SendPushNotificationInput {
  userId: string;
  type: NotificationType;
  title: string;
  body: string;
  dedupeKey?: string;
  url?: string;
}

export interface PushDeliverySummary {
  attempted: number;
  sent: number;
  expiredRemoved: number;
  failed: number;
}

const EMPTY_PUSH_SUMMARY: PushDeliverySummary = {
  attempted: 0,
  sent: 0,
  expiredRemoved: 0,
  failed: 0,
};

/** Reglas de avisos y envío multicanal (IN_APP + Web Push VAPID). */
export class NotificationService {
  constructor(
    private readonly repo: NotificationRepository = notificationRepository,
    private readonly pushRepo: PushRepository = pushRepository,
    private readonly pushSender: typeof sendWebPushNotification = sendWebPushNotification,
  ) {}

  /**
   * Envía una notificación por el canal `PUSH` a todas las suscripciones del usuario:
   * - Si Web Push no está configurado o ya se envió con ese `dedupeKey`, no hace nada.
   * - Si un endpoint devuelve `404` o `410`, elimina la suscripción de `PushSubscription`.
   * - Si al menos un dispositivo la recibe, registra la entrega en `Notification(channel: PUSH)`.
   */
  async sendPush(input: SendPushNotificationInput): Promise<PushDeliverySummary> {
    if (!isWebPushConfigured()) return EMPTY_PUSH_SUMMARY;

    try {
      if (input.dedupeKey) {
        const alreadySent = await this.repo.existsByChannelAndDedupeKey({
          userId: input.userId,
          channel: NotificationChannel.PUSH,
          dedupeKey: input.dedupeKey,
        });
        if (alreadySent) return EMPTY_PUSH_SUMMARY;
      }

      const subscriptions = await this.pushRepo.findByUserId(input.userId);
      if (subscriptions.length === 0) return EMPTY_PUSH_SUMMARY;

      const timestamp = new Date().toISOString();
      const outcomes = await Promise.all(
        subscriptions.map(async (sub) => {
          const outcome = await this.pushSender(
            { endpoint: sub.endpoint, keys: sub.keys },
            {
              type: input.type,
              title: input.title,
              body: input.body,
              ...(input.url ? { url: input.url } : {}),
              timestamp,
            },
          );
          return { id: sub.id, outcome };
        }),
      );

      let sent = 0;
      let failed = 0;
      const expiredIds: string[] = [];

      for (const item of outcomes) {
        if (item.outcome === 'sent') sent += 1;
        else if (item.outcome === 'expired') expiredIds.push(item.id);
        else if (item.outcome === 'failed') failed += 1;
      }

      if (expiredIds.length > 0) {
        await this.pushRepo.deleteByIds(expiredIds);
      }

      if (sent > 0) {
        await this.repo.recordChannelDelivery({
          userId: input.userId,
          type: input.type,
          channel: NotificationChannel.PUSH,
          title: input.title,
          body: input.body,
          ...(input.dedupeKey ? { dedupeKey: input.dedupeKey } : {}),
        });
      }

      return {
        attempted: subscriptions.length,
        sent,
        expiredRemoved: expiredIds.length,
        failed,
      };
    } catch (err) {
      logger.warn(
        { err, userId: input.userId, type: input.type },
        'Error al procesar envío por canal PUSH',
      );
      return EMPTY_PUSH_SUMMARY;
    }
  }

  /**
   * Job diario: decide qué aviso corresponde a cada alumno según el día local del gimnasio,
   * lo guarda en `IN_APP` y despacha por el canal `PUSH` de manera idempotente (`TIPO:YYYY-MM`).
   */
  async runDailyNoticesJob(timeZone: string, now: Date = new Date()): Promise<DailyNoticesResult> {
    const today = localDateKey(now, timeZone);
    const period = localPeriod(now, timeZone);

    const members = await this.repo.findMembersWithUnpaidInvoices();

    const toCreate: NotificationToCreate[] = [];
    for (const member of members) {
      const notice = noticeFor(member.unpaid, today);
      if (!notice) continue;

      toCreate.push({
        userId: member.userId,
        type: notice.type,
        title: notice.title,
        body: notice.body,
        dedupeKey: `${notice.type}:${period}`,
      });
    }

    const created = await this.repo.createMany(toCreate);

    for (const item of toCreate) {
      await this.sendPush({
        userId: item.userId,
        type: item.type,
        title: item.title,
        body: item.body,
        dedupeKey: item.dedupeKey,
        url: '/billing',
      });
    }

    return {
      date: today,
      period,
      members: members.length,
      notices: toCreate.length,
      created,
    };
  }
}

export const notificationService = new NotificationService();
