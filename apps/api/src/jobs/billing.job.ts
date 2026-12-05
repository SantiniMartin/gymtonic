import { logger } from '../lib/logger.js';
import { billingService } from '../modules/billing/billing.service.js';

export interface ScheduledJobHandle {
  stop: () => void;
}

/** Calcula los milisegundos hasta la próxima ejecución diaria a la hora UTC indicada (0-23). */
export function msUntilNextUtcHour(hourUtc: number, now: Date = new Date()): number {
  const safeHour = Math.min(23, Math.max(0, Math.floor(hourUtc)));
  const next = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), safeHour, 0, 0, 0),
  );
  if (next.getTime() <= now.getTime()) {
    next.setUTCDate(next.getUTCDate() + 1);
  }
  return next.getTime() - now.getTime();
}

/**
 * Programa la ejecución diaria del job de cuotas y vencimientos.
 * No requiere dependencias externas y se detiene limpiamente al apagar el servidor.
 */
export function startBillingJobScheduler(
  hourUtc: number,
  runner: () => Promise<unknown> = () => billingService.runDailyBillingJob(),
): ScheduledJobHandle {
  let timer: NodeJS.Timeout | null = null;
  let stopped = false;

  const scheduleNext = () => {
    if (stopped) return;
    const delayMs = msUntilNextUtcHour(hourUtc);
    timer = setTimeout(async () => {
      try {
        const result = await runner();
        logger.info({ result }, 'Job diario de cuotas y vencimientos ejecutado');
      } catch (err) {
        logger.error({ err }, 'Error al ejecutar el job diario de cuotas y vencimientos');
      } finally {
        scheduleNext();
      }
    }, delayMs);
    timer.unref();
  };

  scheduleNext();
  logger.info({ hourUtc }, 'Scheduler diario de cuotas y vencimientos iniciado');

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
