import type { Notification, NotificationType } from '@prisma/client';
import { HttpError } from '../../lib/http-error.js';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// ───────────────────────── DTOs de entrada ─────────────────────────

/** GET /api/notifications?unread= */
export class ListNotificationsQueryDto {
  constructor(public readonly unread: boolean) {}

  static fromQuery(query: any): ListNotificationsQueryDto {
    const raw = query?.unread;
    if (raw === undefined) return new ListNotificationsQueryDto(false);
    if (raw === 'true' || raw === '1') return new ListNotificationsQueryDto(true);
    if (raw === 'false' || raw === '0') return new ListNotificationsQueryDto(false);
    throw HttpError.validation(['unread: debe ser true o false']);
  }
}

/** PATCH /api/notifications/:id/read */
export class NotificationIdParamsDto {
  constructor(public readonly id: string) {}

  static fromParams(params: any): NotificationIdParamsDto {
    const id = params?.id;
    if (typeof id !== 'string' || !UUID_REGEX.test(id)) {
      throw HttpError.validation(['id: debe ser un UUID válido']);
    }
    return new NotificationIdParamsDto(id);
  }
}

// ───────────────────────── DTOs de salida ──────────────────────────

export class NotificationResponseDto {
  constructor(
    public readonly id: string,
    public readonly type: NotificationType,
    public readonly title: string,
    public readonly body: string,
    public readonly readAt: string | null,
    public readonly createdAt: string,
  ) {}

  static fromEntity(entity: Notification): NotificationResponseDto {
    return new NotificationResponseDto(
      entity.id,
      entity.type,
      entity.title,
      entity.body,
      entity.readAt ? entity.readAt.toISOString() : null,
      entity.createdAt.toISOString(),
    );
  }
}

/** PATCH /api/notifications/read-all */
export class MarkAllReadResponseDto {
  constructor(public readonly updated: number) {}
}
