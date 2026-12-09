import type { Request, Response } from 'express';
import { ListNotificationsQueryDto, NotificationIdParamsDto } from './notifications.dto.js';
import { notificationService } from './notifications.service.js';

export class NotificationsController {
  list = async (req: Request, res: Response) => {
    const { unread } = ListNotificationsQueryDto.fromQuery(req.query);
    const notifications = await notificationService.listForUser(req.user!.id, unread);
    res.json(notifications);
  };

  markRead = async (req: Request, res: Response) => {
    const { id } = NotificationIdParamsDto.fromParams(req.params);
    const notification = await notificationService.markRead(req.user!.id, id);
    res.json(notification);
  };

  markAllRead = async (req: Request, res: Response) => {
    const result = await notificationService.markAllRead(req.user!.id);
    res.json(result);
  };
}

export const notificationsController = new NotificationsController();
