import { Role } from '@prisma/client';
import { Router } from 'express';
import { requireAuth } from '../../middlewares/require-auth.js';
import { requireRole } from '../../middlewares/require-role.js';
import { dashboardController } from './dashboard.controller.js';

export const dashboardRouter = Router();

// Solo administradores: primero se valida el token (401) y después el rol (403).
dashboardRouter.use(requireAuth, requireRole(Role.ADMIN));
dashboardRouter.get('/', dashboardController.get);
