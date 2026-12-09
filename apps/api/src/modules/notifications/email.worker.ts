import { Worker } from 'bullmq';
import { logger } from '../../lib/logger.js';
import { sendMail } from '../../lib/mailer.js';
import { EMAIL_QUEUE_NAME, redisConnection, type EmailJobData } from './email.queue.js';

/**
 * Procesa la cola de emails. Si `sendMail` lanza (SMTP caído, mail rechazado),
 * BullMQ reintenta el trabajo según las opciones definidas al encolarlo.
 */
export function startEmailWorker(): Worker<EmailJobData> {
  const worker = new Worker<EmailJobData>(
    EMAIL_QUEUE_NAME,
    async (job) => {
      await sendMail(job.data);
    },
    { connection: redisConnection(), concurrency: 5 },
  );

  worker.on('failed', (job, err) => {
    logger.warn(
      { err, jobId: job?.id, attemptsMade: job?.attemptsMade },
      'Falló el envío de un email de notificación',
    );
  });

  worker.on('error', (err) => {
    logger.error({ err }, 'Error en el worker de emails');
  });

  return worker;
}
