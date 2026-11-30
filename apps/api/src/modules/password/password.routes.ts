import { Router } from 'express';
import { requireAuth } from '../../middlewares/require-auth.js';
import { forgotPasswordRateLimiter } from './forgot-password-rate-limit.js';
import { passwordController } from './password.controller.js';

export const passwordRouter = Router();

// Públicas: quien las usa no puede iniciar sesión.
passwordRouter.post(
  '/forgot-password',
  forgotPasswordRateLimiter,
  passwordController.forgotPassword,
);
passwordRouter.post('/reset-password', passwordController.resetPassword);

// Requiere sesión: cambia la contraseña del usuario logueado.
passwordRouter.patch('/password', requireAuth, passwordController.changePassword);
