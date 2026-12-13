import { buildSignedWebhook, webhookSecret, type SimulatedStatus } from '@/lib/payment-simulation';

/**
 * Pago simulado (Figma 09 · "Práctica · sin cargo real").
 *
 * El webhook de la API exige una firma HMAC con un secreto del servidor, que el navegador no puede
 * tener. Este endpoint la firma por el socio, pero antes comprueba con su propio token que la cuota
 * es suya y sigue impaga.
 */
const NOT_FOUND = { code: 'NOT_FOUND', message: 'Cuota no encontrada' };

function fail(status: number, error: { code: string; message: string }) {
  return Response.json({ error }, { status });
}

export async function POST(request: Request) {
  const authorization = request.headers.get('authorization');
  if (!authorization?.startsWith('Bearer ')) {
    return fail(401, { code: 'UNAUTHORIZED', message: 'Iniciá sesión para pagar' });
  }

  const input = (await request.json().catch(() => null)) as {
    externalId?: unknown;
    invoiceId?: unknown;
    status?: unknown;
  } | null;
  const externalId = typeof input?.externalId === 'string' ? input.externalId.trim() : '';
  const invoiceId = typeof input?.invoiceId === 'string' ? input.invoiceId : '';
  const status: SimulatedStatus = input?.status === 'rejected' ? 'rejected' : 'approved';
  if (!externalId || externalId.length > 100 || !invoiceId) {
    return fail(400, {
      code: 'VALIDATION_ERROR',
      message: 'externalId e invoiceId son obligatorios',
    });
  }

  const api = (process.env.API_INTERNAL_URL ?? 'http://localhost:4000').replace(/\/+$/, '');

  let mine: Response;
  try {
    mine = await fetch(`${api}/api/me/invoices`, {
      headers: { authorization },
      cache: 'no-store',
    });
  } catch {
    return fail(502, { code: 'NETWORK_ERROR', message: 'No se pudo conectar con la API' });
  }
  if (!mine.ok) {
    return fail(mine.status === 401 ? 401 : 502, {
      code: mine.status === 401 ? 'UNAUTHORIZED' : 'BAD_GATEWAY',
      message: mine.status === 401 ? 'Tu sesión venció' : 'No se pudo validar la cuota',
    });
  }
  const invoices = (await mine.json()) as { id: string; status: string }[];
  const invoice = invoices.find((i) => i.id === invoiceId);
  if (!invoice) return fail(404, NOT_FOUND);
  if (invoice.status === 'PAID') {
    return fail(409, { code: 'CONFLICT', message: 'La cuota ya se encuentra pagada' });
  }

  const signed = buildSignedWebhook({ externalId, status, secret: webhookSecret() });
  let webhook: Response;
  try {
    webhook = await fetch(`${api}/api/billing/webhooks/mercadopago`, {
      method: 'POST',
      headers: signed.headers,
      body: signed.body,
      cache: 'no-store',
    });
  } catch {
    return fail(502, { code: 'NETWORK_ERROR', message: 'No se pudo conectar con la API' });
  }

  // Un 401 del webhook es una firma rechazada, no una sesión vencida: no debe disparar un refresh.
  if (webhook.status === 401) {
    return fail(502, {
      code: 'WEBHOOK_SIGNATURE_INVALID',
      message: 'La API rechazó la firma del webhook',
    });
  }

  const text = await webhook.text();
  return new Response(text || null, {
    status: webhook.status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}
