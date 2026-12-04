import { Router } from 'express';
import { requireAuth } from '../../middlewares/require-auth.js';
import { requireRole } from '../../middlewares/require-role.js';
import { progressController } from './progress.controller.js';

// /api/me/progress
export const progressRouter = Router();

// El progreso es del alumno: solo el rol MEMBER (admin y entrenador no tienen perfil de alumno).
progressRouter.use(requireAuth, requireRole('MEMBER'));

progressRouter.get('/', progressController.list);
progressRouter.post('/', progressController.create);
progressRouter.put('/:id', progressController.update);
progressRouter.delete('/:id', progressController.delete);

// /api/me/profile
export const profileRouter = Router();

profileRouter.use(requireAuth, requireRole('MEMBER'));

profileRouter.patch('/', progressController.updateProfile);
