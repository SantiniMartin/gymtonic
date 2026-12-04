/** Configuración del proxy y caché local de ExerciseDB. */
export const EXERCISES_CONFIG = {
  /** Tiempo de vida de un ejercicio en caché antes de refrescarlo contra ExerciseDB (24 h). */
  CACHE_TTL_MS: 24 * 60 * 60 * 1000,
  /** Tiempo de vida en memoria para las listas de filtros (24 h). */
  FILTERS_TTL_MS: 24 * 60 * 60 * 1000,
  /** Timeout máximo por request HTTP hacia ExerciseDB. */
  HTTP_TIMEOUT_MS: 8_000,
} as const;
