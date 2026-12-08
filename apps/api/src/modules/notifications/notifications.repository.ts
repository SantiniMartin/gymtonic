import {
  InvoiceStatus,
  type NotificationChannel,
  type NotificationType,
  Role,
  UserStatus,
} from '@prisma/client';
import { prisma } from '../../db/prisma.js';
import type { UnpaidInvoice } from './notices.js';

/** Un alumno con sus cuotas sin pagar (solo lo necesario para decidir el aviso). */
export interface MemberWithUnpaid {
  userId: string;
  unpaid: UnpaidInvoice[];
}

/** Aviso listo para guardar. `dedupeKey` es la clave de idempotencia (ej. TIPO:YYYY-MM). */
export interface NotificationToCreate {
  userId: string;
  type: NotificationType;
  channel?: NotificationChannel;
  title: string;
  body: string;
  dedupeKey?: string;
}

export class NotificationRepository {
  /**
   * Alumnos activos (no eliminados) que tienen al menos una cuota sin pagar, con esas cuotas.
   * Es una sola consulta y no trae pagos ni cuotas pagadas: los alumnos al día ni aparecen.
   */
  async findMembersWithUnpaidInvoices(): Promise<MemberWithUnpaid[]> {
    const members = await prisma.memberProfile.findMany({
      where: {
        user: { role: Role.MEMBER, status: UserStatus.ACTIVE, deletedAt: null },
        invoices: { some: { status: { not: InvoiceStatus.PAID } } },
      },
      select: {
        userId: true,
        invoices: {
          where: { status: { not: InvoiceStatus.PAID } },
          select: { dueDate: true, status: true },
        },
      },
    });

    return members.map((member) => ({
      userId: member.userId,
      unpaid: member.invoices.map((invoice) => ({
        dueDate: invoice.dueDate.toISOString().slice(0, 10),
        status: invoice.status as UnpaidInvoice['status'],
      })),
    }));
  }

  /**
   * Guarda los avisos nuevos y devuelve cuántos se crearon realmente.
   * La base tiene una restricción única (userId, channel, dedupeKey) y `skipDuplicates`
   * hace que los avisos repetidos se ignoren: correr el job dos veces no duplica nada.
   */
  async createMany(notifications: NotificationToCreate[]): Promise<number> {
    if (notifications.length === 0) return 0;

    const result = await prisma.notification.createMany({
      data: notifications,
      skipDuplicates: true,
    });
    return result.count;
  }

  /** Verifica si ya se registró un envío para ese usuario, canal y clave de idempotencia. */
  async existsByChannelAndDedupeKey(params: {
    userId: string;
    channel: NotificationChannel;
    dedupeKey: string;
  }): Promise<boolean> {
    const found = await prisma.notification.findUnique({
      where: {
        userId_channel_dedupeKey: {
          userId: params.userId,
          channel: params.channel,
          dedupeKey: params.dedupeKey,
        },
      },
      select: { id: true },
    });
    return found !== null;
  }

  /** Persiste el registro de envío en el canal indicado respetando `skipDuplicates`. */
  async recordChannelDelivery(data: {
    userId: string;
    type: NotificationType;
    channel: NotificationChannel;
    title: string;
    body: string;
    dedupeKey?: string;
  }): Promise<void> {
    await prisma.notification.createMany({
      data: [data],
      skipDuplicates: true,
    });
  }
}

export const notificationRepository = new NotificationRepository();
