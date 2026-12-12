import { createApp } from './app.js';
import { env } from './config/env.js';
import { prisma } from './db/prisma.js';
import { startBillingJobScheduler } from './jobs/billing.job.js';
import { startNoticesJobScheduler } from './jobs/notices.job.js';
import { logger } from './lib/logger.js';
import { importExercisesIfMissing } from './modules/exercises/exercises.sync.js';
import { closeEmailQueue } from './modules/notifications/email.queue.js';
import { startEmailWorker } from './modules/notifications/email.worker.js';

const app = createApp();

const billingJob =
  env.NODE_ENV !== 'test' && env.BILLING_JOB_ENABLED
    ? startBillingJobScheduler(env.BILLING_JOB_HOUR_UTC)
    : null;

const server = app.listen(env.PORT, () => {
  logger.info(`🏋️  API de Gym Tonic escuchando en http://localhost:${env.PORT}/api`);
});
const noticesJob =
  env.NODE_ENV !== 'test' && env.NOTICES_JOB_ENABLED
    ? startNoticesJobScheduler(env.NOTICES_JOB_HOUR, env.GYM_TIMEZONE)
    : null;

// En segundo plano: la API atiende mientras se importa y un fallo no la tira abajo.
if (env.NODE_ENV !== 'test' && env.EXERCISES_SYNC_ON_START) {
  void importExercisesIfMissing();
}

const emailWorker = env.NODE_ENV !== 'test' ? startEmailWorker() : null;

async function shutdown(signal: string) {
  logger.info(`${signal} recibido, cerrando servidor...`);
  billingJob?.stop();
  noticesJob?.stop();
  server.close(async () => {
    await emailWorker?.close();
    await closeEmailQueue();
    await prisma.$disconnect();
    process.exit(0);
  });
}

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));
