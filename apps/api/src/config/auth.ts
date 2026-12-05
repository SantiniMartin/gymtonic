/** Parámetros de autenticación. Cambiarlos acá afecta a toda la API. */
export const AUTH_CONFIG = {
  /** Vida del access token (va en el header Authorization). */
  ACCESS_TOKEN_TTL_SECONDS: 15 * 60,
  /** Vida del refresh token (va en cookie httpOnly). */
  REFRESH_TOKEN_TTL_SECONDS: 7 * 24 * 60 * 60,
  /** Nombre de la cookie del refresh token. */
  REFRESH_COOKIE_NAME: 'gt_refresh',
  /** La cookie solo viaja a las rutas de auth: no se manda en cada request de la API. */
  REFRESH_COOKIE_PATH: '/api/auth',
  /** Rate limit del login: intentos fallidos por IP dentro de la ventana. */
  LOGIN_MAX_FAILED_ATTEMPTS: 10,
  LOGIN_WINDOW_MS: 15 * 60 * 1000,
  /** Largo mínimo de contraseña al crear un usuario o cambiarla. */
  PASSWORD_MIN_LENGTH: 8,
  /** Largo máximo de contraseña aceptado (evita hashear entradas enormes). */
  PASSWORD_MAX_LENGTH: 128,
  /** Vida del token de reseteo de contraseña (llega por email y se usa una sola vez). */
  PASSWORD_RESET_TOKEN_TTL_SECONDS: 60 * 60,
  /** Rate limit de forgot-password: pedidos por IP dentro de la ventana (evita el spam de mails). */
  FORGOT_PASSWORD_MAX_REQUESTS: 5,
  FORGOT_PASSWORD_WINDOW_MS: 15 * 60 * 1000,
} as const;
