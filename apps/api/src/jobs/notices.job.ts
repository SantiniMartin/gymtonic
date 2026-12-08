import { msUntilNextLocalHour } from '../lib/gym-time.js';
import { logger } from '../lib/logger.js';
import { notificationService } from '../modules/notifications/notifications.service.js';
import type { ScheduledJobHandle } from './billing.job.js';

/**
 * Programa la ejecución diaria del job de avisos de vencimiento y morosidad a las `hour`:00
 * de la zona horaria del gimnasio (por ejemplo, 9 en "America/Argentina/Buenos_Aires").
 * Una zona horaria inexistente corta el arranque del servidor con un error claro.
 */
export function startNoticesJobScheduler(
  hour: number,
  timeZone: string,
  runner: () => Promise<unknown> = () => notificationService.runDailyNoticesJob(timeZone),
): ScheduledJobHandle {
  let timer: NodeJS.Timeout | null = null;
  let stopped = false;

  const scheduleNext = () => {
    if (stopped) return;
    const delayMs = msUntilNextLocalHour(hour, timeZone);
    timer = setTimeout(async () => {
      try {
        const result = await runner();
        logger.info({ result }, 'Job diario de avisos de vencimiento y morosidad ejecutado');
      } catch (err) {
        logger.error(
          { err },
          'Error al ejecutar el job diario de avisos de vencimiento y morosidad',
        );
      } finally {
        scheduleNext();
      }
    }, delayMs);
    timer.unref();
  };

  scheduleNext();
  logger.info({ hour, timeZone }, 'Scheduler diario de avisos de vencimiento y morosidad iniciado');

  return {
    stop() {
      stopped = true;
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
    },
  };
}
