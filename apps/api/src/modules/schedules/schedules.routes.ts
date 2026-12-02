import { Router } from 'express';
import { requireAuth } from '../../middlewares/require-auth.js';
import { requireRole } from '../../middlewares/require-role.js';
import { scheduleController } from './schedules.controller.js';

export const schedulesRouter = Router();

// Los horarios son del alumno: solo el rol MEMBER (admin y entrenador no tienen perfil de alumno).
schedulesRouter.use(requireAuth, requireRole('MEMBER'));

schedulesRouter.get('/', scheduleController.list);
schedulesRouter.post('/', scheduleController.create);
schedulesRouter.put('/:id', scheduleController.update);
schedulesRouter.delete('/:id', scheduleController.delete);
