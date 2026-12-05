import { Role } from '@prisma/client';
import { Router } from 'express';
import { requireAuth } from '../../middlewares/require-auth.js';
import { requireOnboarding } from '../../middlewares/require-onboarding.js';
import { requireRole } from '../../middlewares/require-role.js';
import { memberController } from './members.controller.js';

export const memberOnboardingRouter = Router();

// El wizard de onboarding requiere estar logueado como alumno, pero NO exige onboarding previo.
memberOnboardingRouter.use(requireAuth, requireRole(Role.MEMBER));
memberOnboardingRouter.get('/', memberController.getOnboarding);
memberOnboardingRouter.post('/', memberController.completeOnboarding);

export const memberTrainerRouter = Router();

// Cambiar de entrenador es una acción posterior al onboarding.
memberTrainerRouter.use(requireAuth, requireRole(Role.MEMBER), requireOnboarding);
memberTrainerRouter.put('/', memberController.changeTrainer);
