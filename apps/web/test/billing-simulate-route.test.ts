import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { POST } from '@/app/billing/simulate/route';

const fetchMock = vi.fn();

const req = (body: unknown, auth: string | null = 'Bearer tok') =>
  new Request('http://web/billing/simulate', {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(auth ? { authorization: auth } : {}) },
    body: JSON.stringify(body),
  });

const INVOICE = '0b1d2a64-0000-4000-8000-000000000001';
const json = (data: unknown, status = 200) =>
  Promise.resolve(new Response(JSON.stringify(data), { status }));

describe('POST /billing/simulate', () => {
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
    vi.stubEnv('API_INTERNAL_URL', 'http://api:4000/');
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it('exige sesión', async () => {
    const res = await POST(req({ externalId: 'x', invoiceId: INVOICE }, null));
    expect(res.status).toBe(401);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('valida el cuerpo', async () => {
    expect((await POST(req({ invoiceId: INVOICE }))).status).toBe(400);
    expect((await POST(req({ externalId: 'x' }))).status).toBe(400);
  });

  it('no firma si la cuota no es del socio', async () => {
    fetchMock.mockReturnValueOnce(json([{ id: 'otra', status: 'PENDING' }]));
    const res = await POST(req({ externalId: 'sim-pay-1', invoiceId: INVOICE }));
    expect(res.status).toBe(404);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]![0]).toBe('http://api:4000/api/me/invoices');
  });

  it('no firma si la cuota ya está pagada', async () => {
    fetchMock.mockReturnValueOnce(json([{ id: INVOICE, status: 'PAID' }]));
    expect((await POST(req({ externalId: 'sim-pay-1', invoiceId: INVOICE }))).status).toBe(409);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('firma y reenvía el webhook a la API con el token del socio', async () => {
    fetchMock
      .mockReturnValueOnce(json([{ id: INVOICE, status: 'OVERDUE' }]))
      .mockReturnValueOnce(json({ status: 'APPROVED', processed: true }));
    const res = await POST(req({ externalId: 'sim-pay-1', invoiceId: INVOICE }));

    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ status: 'APPROVED' });
    expect(fetchMock.mock.calls[0]![1].headers.authorization).toBe('Bearer tok');

    const [url, init] = fetchMock.mock.calls[1]!;
    expect(url).toBe('http://api:4000/api/billing/webhooks/mercadopago');
    expect(init.headers['x-signature']).toMatch(/^ts=\d+,v1=[0-9a-f]{64}$/);
    expect(init.headers['x-request-id']).toBeTruthy();
    expect(JSON.parse(init.body)).toEqual({ data: { id: 'sim-pay-1' }, status: 'approved' });
  });

  it('un 401 del webhook no se confunde con una sesión vencida', async () => {
    fetchMock
      .mockReturnValueOnce(json([{ id: INVOICE, status: 'PENDING' }]))
      .mockReturnValueOnce(json({ error: { message: 'Firma de webhook inválida' } }, 401));
    const res = await POST(req({ externalId: 'sim-pay-1', invoiceId: INVOICE }));
    expect(res.status).toBe(502);
    expect((await res.json()).error.code).toBe('WEBHOOK_SIGNATURE_INVALID');
  });

  it('si la sesión venció responde 401', async () => {
    fetchMock.mockReturnValueOnce(json({}, 401));
    expect((await POST(req({ externalId: 'x', invoiceId: INVOICE }))).status).toBe(401);
  });
});
