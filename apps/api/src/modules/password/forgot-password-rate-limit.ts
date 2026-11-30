import rateLimit from 'express-rate-limit';
import { AUTH_CONFIG } from '../../config/auth.js';
import { HttpError } from '../../lib/http-error.js';

/**
 * Rate limiter para `POST /api/auth/forgot-password`.
 * Cuenta todos los pedidos por IP (cada uno puede disparar un mail),
 * para que la API no se use para llenar de mails la casilla de otra persona.
 */
export const forgotPasswordRateLimiter = rateLimit({
  windowMs: AUTH_CONFIG.FORGOT_PASSWORD_WINDOW_MS,
  limit: AUTH_CONFIG.FORGOT_PASSWORD_MAX_REQUESTS,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  handler: (_req, _res, next) => {
    next(HttpError.tooManyRequests('Demasiados pedidos, intentá más tarde'));
  },
});
