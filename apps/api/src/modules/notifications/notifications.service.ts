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
import { randomUUID } from 'node:crypto';
import { enqueueEmail } from './email.queue.js';
import {
  renderEmail,
  renderNotification,
  type NotificationPayloadMap,
} from './notification-templates.js';
import { HttpError } from '../../lib/http-error.js';
import { MarkAllReadResponseDto, NotificationResponseDto } from './notifications.dto.js';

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

export interface NotifyOptions {
  /** Clave de idempotencia (ej. "PAYMENT_CONFIRMED:inv-123"). Sin clave, no se deduplica. */
  dedupeKey?: string;
  /** Ruta de la web a abrir al tocar la notificación push. */
  url?: string;
}

/** Qué canales terminaron entregando algo (false = ya enviado, omitido o sin destino). */
export interface NotifyResult {
  inApp: boolean;
  email: boolean;
  push: boolean;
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
    private readonly emailEnqueuer: typeof enqueueEmail = enqueueEmail,
  ) {}

  /** Avisos in-app del usuario, del más nuevo al más viejo. */
  async listForUser(userId: string, unreadOnly: boolean): Promise<NotificationResponseDto[]> {
    const items = await this.repo.findInAppByUser(userId, unreadOnly);
    return items.map((item) => NotificationResponseDto.fromEntity(item));
  }

  /** Marca un aviso del usuario como leído. 404 si no existe o es de otro usuario. */
  async markRead(userId: string, id: string): Promise<NotificationResponseDto> {
    const updated = await this.repo.markAsRead(userId, id);
    if (!updated) throw HttpError.notFound('Notificación no encontrada');
    return NotificationResponseDto.fromEntity(updated);
  }

  /** Marca como leídos todos los avisos pendientes del usuario. */
  async markAllRead(userId: string): Promise<MarkAllReadResponseDto> {
    const updated = await this.repo.markAllAsRead(userId);
    return new MarkAllReadResponseDto(updated);
  }
  /**
   * Envía una notificación por los canales pedidos, con el texto de la plantilla del tipo.
   * Con `dedupeKey`, cada canal se entrega una sola vez por usuario.
   */
  async notify<T extends NotificationType>(
    userId: string,
    type: T,
    payload: NotificationPayloadMap[T],
    channels: NotificationChannel[] = [
      NotificationChannel.IN_APP,
      NotificationChannel.EMAIL,
      NotificationChannel.PUSH,
    ],
    options: NotifyOptions = {},
  ): Promise<NotifyResult> {
    const { title, body } = renderNotification(type, payload);
    const { dedupeKey, url } = options;
    const result: NotifyResult = { inApp: false, email: false, push: false };

    if (channels.includes(NotificationChannel.IN_APP)) {
      const created = await this.repo.createMany([
        {
          userId,
          type,
          channel: NotificationChannel.IN_APP,
          title,
          body,
          ...(dedupeKey ? { dedupeKey } : {}),
        },
      ]);
      result.inApp = created > 0;
    }

    if (channels.includes(NotificationChannel.EMAIL)) {
      result.email = await this.deliverEmail({
        userId,
        type,
        title,
        body,
        ...(dedupeKey ? { dedupeKey } : {}),
      });
    }

    if (channels.includes(NotificationChannel.PUSH)) {
      const summary = await this.sendPush({
        userId,
        type,
        title,
        body,
        ...(dedupeKey ? { dedupeKey } : {}),
        ...(url ? { url } : {}),
      });
      result.push = summary.sent > 0;
    }

    return result;
  }

  /** Encola el email del usuario y registra el envío en `Notification(channel: EMAIL)`. */
  private async deliverEmail(input: {
    userId: string;
    type: NotificationType;
    title: string;
    body: string;
    dedupeKey?: string;
  }): Promise<boolean> {
    try {
      if (input.dedupeKey) {
        const alreadySent = await this.repo.existsByChannelAndDedupeKey({
          userId: input.userId,
          channel: NotificationChannel.EMAIL,
          dedupeKey: input.dedupeKey,
        });
        if (alreadySent) return false;
      }

      const contact = await this.repo.findContactById(input.userId);
      if (!contact) return false;

      const email = renderEmail(contact.firstName, { title: input.title, body: input.body });
      const jobKey = `${input.userId}-${input.type}-${input.dedupeKey ?? randomUUID()}`;
      await this.emailEnqueuer(jobKey, { to: contact.email, ...email });

      await this.repo.recordChannelDelivery({
        userId: input.userId,
        type: input.type,
        channel: NotificationChannel.EMAIL,
        title: input.title,
        body: input.body,
        ...(input.dedupeKey ? { dedupeKey: input.dedupeKey } : {}),
      });
      return true;
    } catch (err) {
      logger.warn(
        { err, userId: input.userId, type: input.type },
        'Error al encolar el email de la notificación',
      );
      return false;
    }
  }

  /**
   * Aviso puntual (pago, nómina, rutina): queda en la bandeja de la app y además sale por push.
   * Si algo falla no interrumpe la operación que lo originó.
   */
  async announce(input: SendPushNotificationInput): Promise<void> {
    const { userId, type, title, body, dedupeKey } = input;
    try {
      await this.repo.createMany([
        {
          userId,
          type,
          channel: NotificationChannel.IN_APP,
          title,
          body,
          ...(dedupeKey ? { dedupeKey } : {}),
        },
      ]);
    } catch (err) {
      logger.warn({ err, userId, type }, 'Error al guardar el aviso en la bandeja');
    }
    await this.sendPush(input);
  }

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
        url: '/member/invoices',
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
