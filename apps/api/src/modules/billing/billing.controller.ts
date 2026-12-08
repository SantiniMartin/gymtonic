import type { Request, Response } from 'express';
import {
  CreateManualPaymentDto,
  InvoiceIdParamsDto,
  ListMembersPaymentStatusQueryDto,
  MemberAccountParamsDto,
  PaymentIdParamsDto,
  PaymentWebhookDto,
  RefundPaymentDto,
  RunBillingJobDto,
} from './billing.dto.js';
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

  recordManualPayment = async (req: Request, res: Response) => {
    const dto = CreateManualPaymentDto.fromBody(req.body);
    const result = await billingService.recordManualPayment(req.user!.id, dto);
    res.status(201).json(result);
  };

  refundPayment = async (req: Request, res: Response) => {
    const { id } = PaymentIdParamsDto.fromParams(req.params);
    const dto = RefundPaymentDto.fromBody(req.body);
    const result = await billingService.refundPayment(req.user!.id, id, dto);
    res.json(result);
  };

  listMembersPaymentStatus = async (req: Request, res: Response) => {
    const query = ListMembersPaymentStatusQueryDto.fromQuery(req.query);
    const result = await billingService.listMembersPaymentStatus(query);
    res.json(result);
  };

  getMemberAccount = async (req: Request, res: Response) => {
    const { id } = MemberAccountParamsDto.fromParams(req.params);
    const result = await billingService.getMemberAccount(id);
    res.json(result);
  };

  createCheckout = async (req: Request, res: Response) => {
    const { id } = InvoiceIdParamsDto.fromParams(req.params);
    const result = await billingService.createCheckout(req.user!.id, id);
    res.status(201).json(result);
  };

  mercadopagoWebhook = async (req: Request, res: Response) => {
    const dto = PaymentWebhookDto.fromBody(req.body);
    const xSignature = req.header('x-signature');
    const xRequestId = req.header('x-request-id');
    const result = await billingService.processPaymentWebhook(dto, { xSignature, xRequestId });
    res.json(result);
  };
}

export const billingController = new BillingController();
