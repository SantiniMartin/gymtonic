import { Router } from 'express';
import { requireAuth } from '../../middlewares/require-auth.js';
import { requireRole } from '../../middlewares/require-role.js';
import { shiftController } from './shifts.controller.js';

/** Montado en /trainer/shifts: el entrenador marca y consulta sus propios turnos. */
export const trainerShiftsRouter = Router();

trainerShiftsRouter.use(requireAuth, requireRole('TRAINER'));

trainerShiftsRouter.post('/check-in', shiftController.checkIn);
trainerShiftsRouter.post('/check-out', shiftController.checkOut);
trainerShiftsRouter.get('/', shiftController.list);

/** Montado en /admin/shifts: el admin revisa y corrige turnos (por ejemplo, olvidos de egreso). */
export const adminShiftsRouter = Router();

adminShiftsRouter.use(requireAuth, requireRole('ADMIN'));

adminShiftsRouter.get('/', shiftController.listForAdmin);
adminShiftsRouter.post('/', shiftController.createManual);
adminShiftsRouter.put('/:id', shiftController.correct);
