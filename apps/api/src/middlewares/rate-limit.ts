import rateLimit from 'express-rate-limit';
import { AUTH_CONFIG } from '../config/auth.js';
import { env } from '../config/env.js';
import { HttpError } from '../lib/http-error.js';

/**
 * Rate limiter general para toda la API (`/api`).
 * Protege los endpoints autenticados contra abuso; desactivado en tests.
 */
export const apiRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 300,
  skip: () => env.NODE_ENV === 'test',
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  handler: (_req, _res, next) => {
    next(HttpError.tooManyRequests('Demasiadas solicitudes, intentá más tarde'));
  },
});

/**
 * Rate limiter para `POST /api/auth/login`.
 * Cuenta solo intentos fallidos (`skipSuccessfulRequests: true`) dentro de la ventana.
 */
export const loginRateLimiter = rateLimit({
  windowMs: AUTH_CONFIG.LOGIN_WINDOW_MS,
  limit: AUTH_CONFIG.LOGIN_MAX_FAILED_ATTEMPTS,
  skipSuccessfulRequests: true,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  handler: (_req, _res, next) => {
    next(HttpError.tooManyRequests('Demasiados intentos de inicio de sesión, intentá más tarde'));
  },
});

/**
 * Rate limiter específico para `POST /api/access/scan` en recepción.
 * Permite hasta 60 escaneos por minuto por IP; desactivado en tests.
 */
export const accessScanRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 60,
  skip: () => env.NODE_ENV === 'test',
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  handler: (_req, _res, next) => {
    next(HttpError.tooManyRequests('Demasiados escaneos de QR, esperá unos segundos'));
  },
});
