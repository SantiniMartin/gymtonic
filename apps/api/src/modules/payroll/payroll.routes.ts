import { Role } from '@prisma/client';
import { Router } from 'express';
import { requireAuth } from '../../middlewares/require-auth.js';
import { requireRole } from '../../middlewares/require-role.js';
import { payrollController } from './payroll.controller.js';

export const payrollRouter = Router();

// Solo el entrenador ve su propio salario e histórico. Los middlewares van en cada
// ruta (no con router.use) porque este router se monta en /trainer y no debe
// interceptar las demás rutas /trainer/...
const trainerOnly = [requireAuth, requireRole(Role.TRAINER)];

payrollRouter.get('/salary', ...trainerOnly, payrollController.getSalary);
payrollRouter.get('/payrolls', ...trainerOnly, payrollController.listPayrolls);

// /api/admin/payroll
export const adminPayrollRouter = Router();
adminPayrollRouter.use(requireAuth, requireRole(Role.ADMIN));

adminPayrollRouter.get('/', payrollController.adminList);
adminPayrollRouter.post('/generate', payrollController.adminGenerate);
adminPayrollRouter.post('/:id/pay', payrollController.adminPay);
