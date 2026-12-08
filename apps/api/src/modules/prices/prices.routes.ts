import { Role } from '@prisma/client';
import { Router } from 'express';
import { requireAuth } from '../../middlewares/require-auth.js';
import { requireRole } from '../../middlewares/require-role.js';
import { priceController } from './prices.controller.js';

/** /api/admin/prices: solo administradores. */
export const adminPricesRouter = Router();
adminPricesRouter.use(requireAuth, requireRole(Role.ADMIN));
adminPricesRouter.get('/', priceController.list);
adminPricesRouter.post('/', priceController.create);

/** /api/prices: cualquier usuario logueado (el alumno ve cuánto paga). */
export const pricesRouter = Router();
pricesRouter.use(requireAuth);
pricesRouter.get('/current', priceController.current);
