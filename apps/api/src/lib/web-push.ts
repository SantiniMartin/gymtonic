import type { NotificationType } from '@prisma/client';
import * as webPushModule from 'web-push';
import { env } from '../config/env.js';
import { logger } from './logger.js';

// `web-push` es CommonJS: según el loader ESM el objeto vive en `default` o en el namespace.
const webPush = ((webPushModule as unknown as { default?: typeof webPushModule }).default ??
  webPushModule) as typeof webPushModule;

export interface WebPushTarget {
  endpoint: string;
  keys: {
    p256dh: string;
    auth: string;
  };
}

export interface WebPushPayload {
  type: NotificationType;
  title: string;
  body: string;
  url?: string;
  timestamp: string;
}

export type SendWebPushOutcome = 'sent' | 'expired' | 'failed' | 'unconfigured';

export interface VapidConfig {
  publicKey: string;
  privateKey: string;
  subject: string;
}

/**
 * Obtiene la configuración VAPID actual (leyendo `process.env` con fallback a `env`
 * para permitir sobreescritura limpia en tests con `vi.stubEnv`).
 */
export function getVapidConfig(): VapidConfig | null {
  const publicKey = (process.env.VAPID_PUBLIC_KEY ?? env.VAPID_PUBLIC_KEY).trim();
  const privateKey = (process.env.VAPID_PRIVATE_KEY ?? env.VAPID_PRIVATE_KEY).trim();
  const subject = (
    process.env.VAPID_SUBJECT ??
    env.VAPID_SUBJECT ??
    'mailto:no-reply@gymtonic.local'
  ).trim();

  if (!publicKey || !privateKey) return null;
  return { publicKey, privateKey, subject };
}

export function isWebPushConfigured(): boolean {
  return getVapidConfig() !== null;
}

function getStatusCode(err: unknown): number | undefined {
  if (typeof err === 'object' && err !== null && 'statusCode' in err) {
    const code = (err as { statusCode?: unknown }).statusCode;
    return typeof code === 'number' ? code : undefined;
  }
  return undefined;
}

/**
 * Envía una notificación Web Push firmada con VAPID:
 * - Devuelve `'sent'` si el servicio de push la aceptó (2xx).
 * - Devuelve `'expired'` si el endpoint ya no existe o fue dado de baja (`404` o `410`).
 * - Devuelve `'failed'` ante errores transitorios de red/5xx (logueando sin propagar excepción).
 * - Devuelve `'unconfigured'` si las claves VAPID no están configuradas.
 */
export async function sendWebPushNotification(
  target: WebPushTarget,
  payload: WebPushPayload,
): Promise<SendWebPushOutcome> {
  const config = getVapidConfig();
  if (!config) return 'unconfigured';

  try {
    await webPush.sendNotification(target, JSON.stringify(payload), {
      vapidDetails: {
        subject: config.subject,
        publicKey: config.publicKey,
        privateKey: config.privateKey,
      },
      TTL: 24 * 60 * 60,
    });
    return 'sent';
  } catch (err) {
    const statusCode = getStatusCode(err);
    if (statusCode === 404 || statusCode === 410) {
      return 'expired';
    }
    logger.warn(
      { err, statusCode, endpoint: target.endpoint },
      'Fallo al enviar notificación Web Push',
    );
    return 'failed';
  }
}
