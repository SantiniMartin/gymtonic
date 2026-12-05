import { Router } from 'express';
import { requireAuth } from '../../middlewares/require-auth.js';
import { requireRole } from '../../middlewares/require-role.js';
import { trainerStudentController } from './trainer-students.controller.js';

export const trainerStudentsRouter = Router();

// Solo el entrenador ve a sus alumnos.
trainerStudentsRouter.use(requireAuth, requireRole('TRAINER'));

trainerStudentsRouter.get('/', trainerStudentController.list);
trainerStudentsRouter.get('/:id', trainerStudentController.getById);
