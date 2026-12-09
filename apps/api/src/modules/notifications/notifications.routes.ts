import { Router } from 'express';
import { requireAuth } from '../../middlewares/require-auth.js';
import { notificationsController } from './notifications.controller.js';

export const notificationsRouter = Router();

notificationsRouter.use(requireAuth);

notificationsRouter.get('/', notificationsController.list);
notificationsRouter.patch('/read-all', notificationsController.markAllRead);
notificationsRouter.patch('/:id/read', notificationsController.markRead);
