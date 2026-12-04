import { Role } from '@prisma/client';
import { Router } from 'express';
import { requireAuth } from '../../middlewares/require-auth.js';
import { requireOnboarding } from '../../middlewares/require-onboarding.js';
import { requireRole } from '../../middlewares/require-role.js';
import { scheduleController } from './schedules.controller.js';

export const schedulesRouter = Router();

// Los horarios son del alumno: solo el rol MEMBER con onboarding completado.
schedulesRouter.use(requireAuth, requireRole(Role.MEMBER), requireOnboarding);

schedulesRouter.get('/', scheduleController.list);
schedulesRouter.post('/', scheduleController.create);
schedulesRouter.put('/:id', scheduleController.update);
schedulesRouter.delete('/:id', scheduleController.delete);
