import crypto from 'node:crypto';

export interface WebhookSignatureParams {
  dataId: string;
  requestId: string;
  timestamp: string;
  secret: string;
}

/** Construye el manifest estándar usado para firmar y verificar el header `x-signature`. */
function buildManifest(dataId: string, requestId: string, timestamp: string): string {
  return `id:${dataId};request-id:${requestId};ts:${timestamp};`;
}

/** Genera un header `x-signature` válido (`ts=<ts>,v1=<hmac-hex>`). */
export function buildWebhookSignature(params: WebhookSignatureParams): string {
  const manifest = buildManifest(params.dataId, params.requestId, params.timestamp);
  const digest = crypto.createHmac('sha256', params.secret).update(manifest).digest('hex');
  return `ts=${params.timestamp},v1=${digest}`;
}

/**
 * Valida la firma HMAC-SHA256 del header `x-signature` usando comparación en tiempo constante.
 * Devuelve `false` si el header falta, está mal formado o no coincide con la firma esperada.
 */
export function verifyWebhookSignature(input: {
  xSignature: string | undefined;
  xRequestId: string | undefined;
  dataId: string;
  secret: string;
}): boolean {
  if (!input.xSignature || !input.xRequestId || !input.dataId || !input.secret) {
    return false;
  }

  let ts: string | undefined;
  let v1: string | undefined;

  for (const part of input.xSignature.split(',')) {
    const [rawKey, rawVal] = part.split('=');
    const key = rawKey?.trim();
    const val = rawVal?.trim();
    if (key === 'ts' && val) ts = val;
    if (key === 'v1' && val) v1 = val;
  }

  if (!ts || !v1 || !/^[0-9a-f]{64}$/i.test(v1)) {
    return false;
  }

  const manifest = buildManifest(input.dataId, input.xRequestId, ts);
  const expected = crypto.createHmac('sha256', input.secret).update(manifest).digest('hex');

  const receivedBuf = Buffer.from(v1.toLowerCase(), 'hex');
  const expectedBuf = Buffer.from(expected, 'hex');
  if (receivedBuf.length !== expectedBuf.length) return false;

  return crypto.timingSafeEqual(receivedBuf, expectedBuf);
}
