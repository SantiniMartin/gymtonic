import { Role } from '@prisma/client';
import { Router } from 'express';
import { accessScanRateLimiter } from '../../middlewares/rate-limit.js';
import { requireAuth } from '../../middlewares/require-auth.js';
import { requireRole } from '../../middlewares/require-role.js';
import { accessController } from './access.controller.js';

// /api/access (recepción / kiosco con rol ADMIN)
export const accessRouter = Router();
accessRouter.use(requireAuth, requireRole(Role.ADMIN));

accessRouter.post('/scan', accessScanRateLimiter, accessController.scan);

// /api/admin/access-logs
export const adminAccessLogsRouter = Router();
adminAccessLogsRouter.use(requireAuth, requireRole(Role.ADMIN));

adminAccessLogsRouter.get('/', accessController.listLogs);
