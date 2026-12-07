import { localDateKey, localPeriod } from '../../lib/gym-time.js';
import { noticeFor } from './notices.js';
import { notificationRepository, type NotificationToCreate } from './notifications.repository.js';

export interface DailyNoticesResult {
  /** Día local del gimnasio para el que se evaluó, "YYYY-MM-DD". */
  date: string;
  /** Mes local del gimnasio usado en el dedupeKey, "YYYY-MM". */
  period: string;
  /** Alumnos activos con al menos una cuota sin pagar. */
  members: number;
  /** Avisos que correspondían según la situación de cada alumno. */
  notices: number;
  /** Avisos realmente creados (los ya enviados este mes se ignoran). */
  created: number;
}

/** Reglas de los avisos de vencimiento y morosidad. */
export class NotificationService {
  /**
   * Job diario: decide qué aviso corresponde a cada alumno según el día local del gimnasio
   * y lo guarda. Es idempotente: el dedupeKey es TIPO:YYYY-MM, así que cada alumno recibe
   * como máximo un aviso de cada tipo por mes, aunque el job corra varias veces.
   */
  async runDailyNoticesJob(timeZone: string, now: Date = new Date()): Promise<DailyNoticesResult> {
    const today = localDateKey(now, timeZone);
    const period = localPeriod(now, timeZone);

    const members = await notificationRepository.findMembersWithUnpaidInvoices();

    const toCreate: NotificationToCreate[] = [];
    for (const member of members) {
      const notice = noticeFor(member.unpaid, today);
      if (!notice) continue;

      toCreate.push({
        userId: member.userId,
        type: notice.type,
        title: notice.title,
        body: notice.body,
        dedupeKey: `${notice.type}:${period}`,
      });
    }

    const created = await notificationRepository.createMany(toCreate);

    return {
      date: today,
      period,
      members: members.length,
      notices: toCreate.length,
      created,
    };
  }
}

export const notificationService = new NotificationService();
