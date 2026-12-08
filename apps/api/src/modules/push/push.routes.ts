import { Router } from 'express';
import { requireAuth } from '../../middlewares/require-auth.js';
import { pushController } from './push.controller.js';

export const pushRouter = Router();

pushRouter.get('/vapid-public-key', pushController.getVapidPublicKey);
pushRouter.post('/subscribe', requireAuth, pushController.subscribe);
pushRouter.delete('/subscribe', requireAuth, pushController.unsubscribe);
