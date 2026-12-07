import type { Request, Response } from 'express';
import { CreatePriceDto } from './prices.dto.js';
import { priceService } from './prices.service.js';

export class PriceController {
  list = async (_req: Request, res: Response) => {
    res.json(await priceService.list());
  };

  current = async (_req: Request, res: Response) => {
    res.json(await priceService.getCurrentPrice());
  };

  create = async (req: Request, res: Response) => {
    const dto = CreatePriceDto.fromBody(req.body);
    const price = await priceService.create(req.user!.id, dto);
    res.status(201).json(price);
  };
}

export const priceController = new PriceController();
