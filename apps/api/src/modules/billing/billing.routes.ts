import { Role } from '@prisma/client';
import { Router } from 'express';
import { requireAuth } from '../../middlewares/require-auth.js';
import { requireOnboarding } from '../../middlewares/require-onboarding.js';
import { requireRole } from '../../middlewares/require-role.js';
import { billingController } from './billing.controller.js';

// /api/admin/billing
export const adminBillingRouter = Router();
adminBillingRouter.use(requireAuth, requireRole(Role.ADMIN));

adminBillingRouter.post('/jobs/run', billingController.runJob);

// /api/admin/payments
export const adminPaymentsRouter = Router();
adminPaymentsRouter.use(requireAuth, requireRole(Role.ADMIN));

adminPaymentsRouter.post('/manual', billingController.recordManualPayment);
adminPaymentsRouter.post('/:id/refund', billingController.refundPayment);

// /api/admin/members
export const adminMembersBillingRouter = Router();
adminMembersBillingRouter.use(requireAuth, requireRole(Role.ADMIN));

// /payments-status va antes que /:id/account para que no colisione con :id.
adminMembersBillingRouter.get('/payments-status', billingController.listMembersPaymentStatus);
adminMembersBillingRouter.get('/:id/account', billingController.getMemberAccount);

// /api/me/invoices
export const memberInvoicesRouter = Router();
memberInvoicesRouter.use(requireAuth, requireRole(Role.MEMBER), requireOnboarding);

memberInvoicesRouter.get('/', billingController.listMine);

// /api/billing
export const billingRouter = Router();

billingRouter.post(
  '/invoices/:id/checkout',
  requireAuth,
  requireRole(Role.MEMBER),
  requireOnboarding,
  billingController.createCheckout,
);
// Webhook autenticado mediante firma HMAC en `x-signature` (no lleva JWT de usuario).
billingRouter.post('/webhooks/mercadopago', billingController.mercadopagoWebhook);
