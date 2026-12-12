/** Importación manual del catálogo: `pnpm --filter @gymtonic/api exercises:sync`. */
import { prisma } from '../db/prisma.js';
import { logger } from '../lib/logger.js';
import { syncExercises } from '../modules/exercises/exercises.sync.js';

try {
  const result = await syncExercises();
  logger.info({ ...result }, 'Catálogo de ExerciseDB importado');
} catch (err) {
  logger.error({ err }, 'No se pudo importar el catálogo de ExerciseDB');
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
