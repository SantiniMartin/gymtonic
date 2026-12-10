import { Router } from 'express';
import { env } from './config/env.js';
import { createDocsRouter } from './modules/docs/docs.routes.js';
import { accessRouter, adminAccessLogsRouter } from './modules/access/access.routes.js';
import { auditRouter } from './modules/audit/audit.routes.js';
import { authRouter } from './modules/auth/auth.routes.js';
import {
  adminBillingRouter,
  adminMembersBillingRouter,
  adminPaymentsRouter,
  billingRouter,
  memberInvoicesRouter,
} from './modules/billing/billing.routes.js';
import { exercisesRouter } from './modules/exercises/exercises.routes.js';
import { healthRouter } from './modules/health/health.routes.js';
import { memberOnboardingRouter, memberTrainerRouter } from './modules/members/members.routes.js';
import { notificationsRouter } from './modules/notifications/notifications.routes.js';
import { passwordRouter } from './modules/password/password.routes.js';
import { adminPayrollRouter, payrollRouter } from './modules/payroll/payroll.routes.js';
import { profileRouter, progressRouter } from './modules/progress/progress.routes.js';
import { adminPricesRouter, pricesRouter } from './modules/prices/prices.routes.js';
import { pushRouter } from './modules/push/push.routes.js';
import { adminMembersQrRouter, memberQrRouter } from './modules/qr/qr.routes.js';
import {
  historyRouter,
  routinesRouter,
  trainerRoutinesRouter,
} from './modules/routines/routines.routes.js';
import { schedulesRouter } from './modules/schedules/schedules.routes.js';
import { adminShiftsRouter, trainerShiftsRouter } from './modules/shifts/shifts.routes.js';
import { trainerStudentsRouter } from './modules/trainer-students/trainer-students.routes.js';
import { trainersRouter } from './modules/trainers/trainers.routes.js';
import { usersRouter } from './modules/users/users.routes.js';
import { dashboardRouter } from './modules/dashboard/dashboard.routes.js';
import { reportsRouter } from './modules/reports/reports.routes.js';

/** Router raíz de la API (montado en /api). Cada módulo nuevo se registra acá. */
export const apiRouter = Router();

apiRouter.use('/health', healthRouter);
if (env.DOCS_ENABLED) apiRouter.use('/docs', createDocsRouter());
apiRouter.use('/auth', authRouter);
apiRouter.use('/auth', passwordRouter);
apiRouter.use('/trainers', trainersRouter);
apiRouter.use('/exercises', exercisesRouter);
apiRouter.use('/access', accessRouter);
apiRouter.use('/admin/access-logs', adminAccessLogsRouter);
apiRouter.use('/admin/audit-logs', auditRouter);
apiRouter.use('/admin/billing', adminBillingRouter);
apiRouter.use('/billing', billingRouter);
apiRouter.use('/admin/payments', adminPaymentsRouter);
apiRouter.use('/admin/payroll', adminPayrollRouter);
apiRouter.use('/admin/users', usersRouter);
apiRouter.use('/admin/members', adminMembersBillingRouter);
apiRouter.use('/admin/members', adminMembersQrRouter);
apiRouter.use('/trainer/students', trainerStudentsRouter);
apiRouter.use('/me/onboarding', memberOnboardingRouter);
apiRouter.use('/me/schedules', schedulesRouter);
apiRouter.use('/me/progress', progressRouter);
apiRouter.use('/me/profile', profileRouter);
apiRouter.use('/me/trainer', memberTrainerRouter);
apiRouter.use('/me/routines', routinesRouter);
apiRouter.use('/me/history', historyRouter);
apiRouter.use('/admin/prices', adminPricesRouter);
apiRouter.use('/prices', pricesRouter);
apiRouter.use('/notifications', notificationsRouter);
apiRouter.use('/push', pushRouter);
apiRouter.use('/me/invoices', memberInvoicesRouter);
apiRouter.use('/me/qr', memberQrRouter);
apiRouter.use('/trainer/routines', trainerRoutinesRouter);
apiRouter.use('/trainer', payrollRouter);
apiRouter.use('/trainer/shifts', trainerShiftsRouter);
apiRouter.use('/admin/shifts', adminShiftsRouter);
apiRouter.use('/admin/dashboard', dashboardRouter);
apiRouter.use('/admin/reports', reportsRouter);
