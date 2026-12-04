import { Role } from '@prisma/client';
import { Router } from 'express';
import { requireAuth } from '../../middlewares/require-auth.js';
import { requireRole } from '../../middlewares/require-role.js';
import { memberController } from './members.controller.js';

export const memberTrainerRouter = Router();

// Solo los alumnos eligen su entrenador: primero se valida el token (401), después el rol (403).
memberTrainerRouter.use(requireAuth, requireRole(Role.MEMBER));
memberTrainerRouter.put('/', memberController.changeTrainer);