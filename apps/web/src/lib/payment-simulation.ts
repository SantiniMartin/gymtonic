/**
 * Firma del webhook de pago simulado. Replica el contrato de la API (`x-signature` =
 * `ts=<ts>,v1=<HMAC-SHA256>` sobre `id:<externalId>;request-id:<requestId>;ts:<ts>;`).
 *
 * Solo se usa en el servidor del web (`/billing/simulate`): el secreto nunca llega al navegador.
 */
import crypto from 'node:crypto';

/** Mismo valor por defecto que `MP_WEBHOOK_SECRET` en la API. */
export const DEFAULT_WEBHOOK_SECRET = 'gymtonic-dev-webhook-secret-change-in-prod';

export type SimulatedStatus = 'approved' | 'rejected';

export function webhookSecret(env: Record<string, string | undefined> = process.env): string {
  return env.MP_WEBHOOK_SECRET?.trim() || DEFAULT_WEBHOOK_SECRET;
}

export function buildWebhookSignature(params: {
  externalId: string;
  requestId: string;
  timestamp: string;
  secret: string;
}): string {
  const manifest = `id:${params.externalId};request-id:${params.requestId};ts:${params.timestamp};`;
  const digest = crypto.createHmac('sha256', params.secret).update(manifest).digest('hex');
  return `ts=${params.timestamp},v1=${digest}`;
}

/** Cabeceras y cuerpo del `POST /api/billing/webhooks/mercadopago` firmado. */
export function buildSignedWebhook(params: {
  externalId: string;
  status: SimulatedStatus;
  secret: string;
  now?: Date;
  requestId?: string;
}) {
  const timestamp = String((params.now ?? new Date()).getTime());
  const requestId = params.requestId ?? crypto.randomUUID();
  return {
    headers: {
      'Content-Type': 'application/json',
      'x-request-id': requestId,
      'x-signature': buildWebhookSignature({
        externalId: params.externalId,
        requestId,
        timestamp,
        secret: params.secret,
      }),
    },
    body: JSON.stringify({ data: { id: params.externalId }, status: params.status }),
  };
}
