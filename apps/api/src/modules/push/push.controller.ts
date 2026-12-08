import type { Request, Response } from 'express';
import { SubscribePushDto, UnsubscribePushDto } from './push.dto.js';
import { pushService } from './push.service.js';

export class PushController {
  getVapidPublicKey = (_req: Request, res: Response) => {
    const result = pushService.getVapidPublicKey();
    res.json(result);
  };

  subscribe = async (req: Request, res: Response) => {
    const dto = SubscribePushDto.fromBody(req.body);
    const subscription = await pushService.subscribe(req.user!.id, dto);
    res.status(201).json(subscription);
  };

  unsubscribe = async (req: Request, res: Response) => {
    const dto = UnsubscribePushDto.fromBody(req.body);
    await pushService.unsubscribe(req.user!.id, dto);
    res.status(204).send();
  };
}

export const pushController = new PushController();
