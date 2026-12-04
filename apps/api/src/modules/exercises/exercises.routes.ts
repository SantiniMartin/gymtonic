import { Router } from 'express';
import { requireAuth } from '../../middlewares/require-auth.js';
import { requireOnboarding } from '../../middlewares/require-onboarding.js';
import { exerciseController } from './exercises.controller.js';

export const exercisesRouter = Router();

// Accesible para entrenadores, admins y alumnos que ya completaron el onboarding.
exercisesRouter.use(requireAuth, requireOnboarding);

exercisesRouter.get('/', exerciseController.list);
// `/filters` debe declararse antes de `/:externalId` para no tomarse como un id.
exercisesRouter.get('/filters', exerciseController.getFilters);
exercisesRouter.get('/:externalId', exerciseController.getById);
