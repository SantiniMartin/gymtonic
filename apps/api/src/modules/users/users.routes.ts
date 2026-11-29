import { Role } from '@prisma/client';
import { Router } from 'express';
import { requireAuth } from '../../middlewares/require-auth.js';
import { requireRole } from '../../middlewares/require-role.js';
import { userController } from './users.controller.js';

export const usersRouter = Router();

// Todo el módulo es solo para ADMIN: sin token → 401, con otro rol → 403.
usersRouter.use(requireAuth, requireRole(Role.ADMIN));

usersRouter.get('/', userController.list);
usersRouter.post('/', userController.create);
usersRouter.get('/:id', userController.getById);
usersRouter.put('/:id', userController.update);
usersRouter.patch('/:id/role', userController.changeRole);
usersRouter.patch('/:id/status', userController.changeStatus);
usersRouter.delete('/:id', userController.remove);
