import { Role } from '@prisma/client';
import { Router } from 'express';
import { requireAuth } from '../../middlewares/require-auth.js';
import { requireRole } from '../../middlewares/require-role.js';
import { reportController } from './reports.controller.js';

export const reportsRouter = Router();

reportsRouter.use(requireAuth, requireRole(Role.ADMIN));

// GET /api/admin/reports/:type.xlsx?from=YYYY-MM-DD&to=YYYY-MM-DD
reportsRouter.get('/:file', reportController.download);
