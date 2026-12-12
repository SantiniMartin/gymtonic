/** Configuración del proxy y caché local de ExerciseDB. */
export const EXERCISES_CONFIG = {
  /** Tiempo de vida de un ejercicio en caché antes de refrescarlo contra ExerciseDB (24 h). */
  CACHE_TTL_MS: 24 * 60 * 60 * 1000,
  /** Timeout máximo por request HTTP hacia ExerciseDB. */
  HTTP_TIMEOUT_MS: 8_000,
  /** Ejercicios por pedido al importar (máximo que acepta ExerciseDB). */
  SYNC_PAGE_SIZE: 25,
  /** Pausa entre pedidos de la importación, para no saturar el servicio. */
  SYNC_DELAY_MS: 1_000,
  /** Intentos por página antes de abortar la importación; la espera se duplica en cada uno. */
  SYNC_MAX_ATTEMPTS: 5,
  SYNC_RETRY_BASE_MS: 5_000,
  /** Tope de seguridad de páginas (el catálogo actual son 60). */
  SYNC_MAX_PAGES: 200,
} as const;
