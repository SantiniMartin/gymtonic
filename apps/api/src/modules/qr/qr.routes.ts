import { Role } from '@prisma/client';
import { Router } from 'express';
import { requireAuth } from '../../middlewares/require-auth.js';
import { requireRole } from '../../middlewares/require-role.js';
import { qrController } from './qr.controller.js';

// /api/me/qr
export const memberQrRouter = Router();

// El QR es del alumno: solo el rol MEMBER.
memberQrRouter.use(requireAuth, requireRole(Role.MEMBER));

memberQrRouter.get('/', qrController.issue);

// /api/admin/members
export const adminMembersQrRouter = Router();

// Rotar el secreto es una acción de administración.
adminMembersQrRouter.use(requireAuth, requireRole(Role.ADMIN));

adminMembersQrRouter.post('/:id/qr/rotate', qrController.rotate);
