import { Role } from '@prisma/client';
import { Router } from 'express';
import { requireAuth } from '../../middlewares/require-auth.js';
import { requireRole } from '../../middlewares/require-role.js';
import { auditController } from './audit.controller.js';

export const auditRouter = Router();

// Todo el módulo es solo para administradores:
// primero se valida el token (401) y después el rol (403).
auditRouter.use(requireAuth, requireRole(Role.ADMIN));

auditRouter.get('/', auditController.list);
