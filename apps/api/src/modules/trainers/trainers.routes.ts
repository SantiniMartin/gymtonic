import { Router } from 'express';
import { requireAuth } from '../../middlewares/require-auth.js';
import { trainerController } from './trainers.controller.js';

export const trainersRouter = Router();

// Hay que estar logueado: el filtro de compatibilidad usa el id del alumno.
trainersRouter.use(requireAuth);
trainersRouter.get('/', trainerController.list);
trainersRouter.get('/:id', trainerController.getById);
