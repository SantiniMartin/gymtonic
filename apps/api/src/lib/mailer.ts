import nodemailer from 'nodemailer';
import { env } from '../config/env.js';

/** Transporte SMTP. En desarrollo apunta a Mailhog (sin TLS ni autenticación). */
const transporter = nodemailer.createTransport({
  host: env.SMTP_HOST,
  port: env.SMTP_PORT,
  secure: false,
  ignoreTLS: env.NODE_ENV !== 'production',
});

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
}

/** Envía un mail con el remitente configurado. Lanza si el servidor SMTP lo rechaza. */
export async function sendMail(message: MailMessage): Promise<void> {
  await transporter.sendMail({ from: env.SMTP_FROM, ...message });
}

export function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export interface PasswordResetEmailParams {
  to: string;
  firstName: string;
  token: string;
  expiresInMinutes: number;
}

/** Arma y envía el mail con el link para restablecer la contraseña. */
export async function sendPasswordResetEmail(params: PasswordResetEmailParams): Promise<void> {
  const { to, firstName, token, expiresInMinutes } = params;
  const link = `${env.WEB_BASE_URL}/reset-password?token=${encodeURIComponent(token)}`;
  const name = escapeHtml(firstName);

  await sendMail({
    to,
    subject: 'Restablecé tu contraseña de Gym Tonic',
    text: [
      `Hola ${firstName},`,
      '',
      'Recibimos un pedido para restablecer tu contraseña de Gym Tonic.',
      `Ingresá a este enlace dentro de los próximos ${expiresInMinutes} minutos:`,
      link,
      '',
      'Si no fuiste vos, ignorá este mensaje: tu contraseña no cambia.',
    ].join('\n'),
    html: [
      `<p>Hola ${name},</p>`,
      '<p>Recibimos un pedido para restablecer tu contraseña de Gym Tonic.</p>',
      `<p><a href="${link}">Restablecer mi contraseña</a></p>`,
      `<p>El enlace vence en ${expiresInMinutes} minutos y se puede usar una sola vez.</p>`,
      '<p>Si no fuiste vos, ignorá este mensaje: tu contraseña no cambia.</p>',
    ].join('\n'),
  });
}
