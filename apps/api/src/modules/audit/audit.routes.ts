import { Router } from 'express';
import { auditController } from './audit.controller.js';

export const auditRouter = Router();

// TODO: proteger con requireAuth + requireRole(ADMIN) (issue #4). Ver nota en el PR.
auditRouter.get('/', auditController.list);