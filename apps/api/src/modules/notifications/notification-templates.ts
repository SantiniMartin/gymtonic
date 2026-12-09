import type { NotificationType } from '@prisma/client';
import { env } from '../../config/env.js';
import { escapeHtml } from '../../lib/mailer.js';

/** Datos que necesita cada plantilla para armar el texto. Los valores ya vienen formateados. */
export interface NotificationPayloadMap {
  DUE_SOON: { dueDate: string };
  DEBT_ONE: Record<string, never>;
  ACCESS_BLOCKED: Record<string, never>;
  ROUTINE_ASSIGNED: { routineName: string; trainerName: string };
  PAYMENT_CONFIRMED: { period: string; amount: string };
  PAYROLL_PAID: { period: string; amount: string };
}

export interface RenderedNotification {
  title: string;
  body: string;
}

export interface RenderedEmail {
  subject: string;
  text: string;
  html: string;
}

type Templates = {
  [T in NotificationType]: (payload: NotificationPayloadMap[T]) => RenderedNotification;
};

const templates: Templates = {
  DUE_SOON: ({ dueDate }) => ({
    title: 'Tu cuota está por vencer',
    body: `Tu cuota vence el ${dueDate}.`,
  }),
  DEBT_ONE: () => ({
    title: 'Tenés una cuota pendiente',
    body: 'Adeudás 1 cuota. Podés seguir entrando, pero regularizá tu pago cuanto antes.',
  }),
  ACCESS_BLOCKED: () => ({
    title: 'Acceso bloqueado',
    body: 'Adeudás 2 o más cuotas. Acercate a mesa de entrada para regularizar tu situación.',
  }),
  ROUTINE_ASSIGNED: ({ routineName, trainerName }) => ({
    title: 'Nueva rutina asignada',
    body: `${trainerName} te asignó la rutina "${routineName}".`,
  }),
  PAYMENT_CONFIRMED: ({ period, amount }) => ({
    title: 'Pago confirmado',
    body: `Recibimos tu pago de ${amount} correspondiente a ${period}. ¡Gracias!`,
  }),
  PAYROLL_PAID: ({ period, amount }) => ({
    title: 'Liquidación pagada',
    body: `Tu liquidación de ${period} por ${amount} ya fue pagada.`,
  }),
};

/** Arma el título y el cuerpo de una notificación según su tipo. */
export function renderNotification<T extends NotificationType>(
  type: T,
  payload: NotificationPayloadMap[T],
): RenderedNotification {
  const render = templates[type] as (p: NotificationPayloadMap[T]) => RenderedNotification;
  return render(payload);
}

/** Arma el mail (asunto, texto plano y HTML) a partir de una notificación ya renderizada. */
export function renderEmail(firstName: string, notification: RenderedNotification): RenderedEmail {
  const name = escapeHtml(firstName);
  const title = escapeHtml(notification.title);
  const body = escapeHtml(notification.body);

  return {
    subject: `${notification.title} · Gym Tonic`,
    text: [
      `Hola ${firstName},`,
      '',
      notification.body,
      '',
      `Ingresá a Gym Tonic: ${env.WEB_BASE_URL}`,
    ].join('\n'),
    html: [
      `<p>Hola ${name},</p>`,
      `<p><strong>${title}</strong></p>`,
      `<p>${body}</p>`,
      `<p><a href="${env.WEB_BASE_URL}">Ingresar a Gym Tonic</a></p>`,
    ].join('\n'),
  };
}
