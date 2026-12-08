import { Role } from '@prisma/client';
import { Router } from 'express';
import { requireAuth } from '../../middlewares/require-auth.js';
import { requireOnboarding } from '../../middlewares/require-onboarding.js';
import { requireRole } from '../../middlewares/require-role.js';
import { routineController } from './routines.controller.js';

// /api/me/routines
export const routinesRouter = Router();

// Las rutinas son del alumno: solo el rol MEMBER con onboarding completado.
routinesRouter.use(requireAuth, requireRole(Role.MEMBER), requireOnboarding);

routinesRouter.get('/', routineController.list);
// /checks va antes que /:id para que no se confunda con un id.
routinesRouter.post('/checks/batch', routineController.createChecksBatch);
routinesRouter.post('/checks', routineController.createCheck);
routinesRouter.delete('/checks/:id', routineController.deleteCheck);
routinesRouter.get('/:id', routineController.getById);
routinesRouter.get('/:id/pdf', routineController.memberPdf);

// /api/me/history
export const historyRouter = Router();

historyRouter.use(requireAuth, requireRole(Role.MEMBER), requireOnboarding);

historyRouter.get('/', routineController.history);

// /api/trainer/routines
export const trainerRoutinesRouter = Router();

// El entrenador solo accede a las rutinas que armó él.
trainerRoutinesRouter.use(requireAuth, requireRole(Role.TRAINER));

trainerRoutinesRouter.get('/', routineController.trainerList);
trainerRoutinesRouter.post('/', routineController.trainerCreate);
trainerRoutinesRouter.get('/:id/pdf', routineController.trainerPdf);
trainerRoutinesRouter.get('/:id', routineController.trainerGetById);
trainerRoutinesRouter.put('/:id', routineController.trainerUpdate);
trainerRoutinesRouter.delete('/:id', routineController.trainerDelete);
