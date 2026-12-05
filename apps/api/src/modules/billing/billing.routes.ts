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

// /api/me/invoices
export const memberInvoicesRouter = Router();
memberInvoicesRouter.use(requireAuth, requireRole(Role.MEMBER), requireOnboarding);

memberInvoicesRouter.get('/', billingController.listMine);
