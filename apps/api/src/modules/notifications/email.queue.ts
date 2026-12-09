import { Queue, type ConnectionOptions, type JobsOptions } from 'bullmq';
import { env } from '../../config/env.js';

export const EMAIL_QUEUE_NAME = 'notification-emails';

/** Lo mínimo que necesita el worker para enviar el mail con `sendMail`. */
export interface EmailJobData {
  to: string;
  subject: string;
  text: string;
  html: string;
}

/** Reintentos: hasta 5 intentos, esperando 5 s, 10 s, 20 s... entre cada uno. */
const JOB_OPTIONS: JobsOptions = {
  attempts: 5,
  backoff: { type: 'exponential', delay: 5_000 },
  removeOnComplete: { age: 60 * 60, count: 1_000 },
  removeOnFail: { age: 7 * 24 * 60 * 60 },
};

/** Convierte REDIS_URL en las opciones de conexión que entiende BullMQ. */
export function redisConnection(): ConnectionOptions {
  const url = new URL(env.REDIS_URL);
  return {
    host: url.hostname,
    port: Number(url.port || 6379),
    ...(url.username ? { username: decodeURIComponent(url.username) } : {}),
    ...(url.password ? { password: decodeURIComponent(url.password) } : {}),
    ...(url.protocol === 'rediss:' ? { tls: {} } : {}),
  };
}

let queue: Queue<EmailJobData> | undefined;

/** La cola se crea recién al usarla, así que importar este archivo no abre ninguna conexión. */
function getEmailQueue(): Queue<EmailJobData> {
  queue ??= new Queue<EmailJobData>(EMAIL_QUEUE_NAME, { connection: redisConnection() });
  return queue;
}

/**
 * Encola un email. `jobKey` identifica el envío (BullMQ no acepta ":" en los ids),
 * así que encolar dos veces la misma clave no duplica el trabajo.
 */
export async function enqueueEmail(jobKey: string, data: EmailJobData): Promise<void> {
  await getEmailQueue().add('send-email', data, {
    ...JOB_OPTIONS,
    jobId: jobKey.replaceAll(':', '-'),
  });
}

export async function closeEmailQueue(): Promise<void> {
  await queue?.close();
  queue = undefined;
}
