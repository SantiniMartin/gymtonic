import type { Request, Response } from 'express';
import { RunBillingJobDto } from './billing.dto.js';
import { billingService } from './billing.service.js';

export class BillingController {
  runJob = async (req: Request, res: Response) => {
    const dto = RunBillingJobDto.fromBody(req.body);
    const result = await billingService.runDailyBillingJob(dto.referenceDate, req.user!.id);
    res.json(result);
  };

  listMine = async (req: Request, res: Response) => {
    const invoices = await billingService.listMemberInvoices(req.user!.id);
    res.json(invoices);
  };
}

export const billingController = new BillingController();
