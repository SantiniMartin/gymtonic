import { describe, expect, it } from 'vitest';
import {
  accessRule,
  formatDayMonth,
  paidInvoices,
  periodLabel,
  unpaidInvoices,
} from '@/lib/billing';
import type { Invoice } from '@/lib/home';
import crypto from 'node:crypto';
import {
  DEFAULT_WEBHOOK_SECRET,
  buildSignedWebhook,
  webhookSecret,
} from '@/lib/payment-simulation';

const inv = (id: string, dueDate: string, status: Invoice['status']): Invoice => ({
  id,
  period: dueDate.slice(0, 7),
  amount: 30000,
  dueDate,
  status,
  paidAt: status === 'PAID' ? '2026-12-03T15:00:00.000Z' : null,
});

/**
 * Verificador equivalente al de la API (`webhook-signature.ts`). No se importa de `apps/api`
 * porque la imagen Docker del web no incluye esa carpeta y `next build` también compila los tests.
 */
function verifyWebhookSignature(input: {
  xSignature: string;
  xRequestId: string;
  dataId: string;
  secret: string;
}): boolean {
  const ts = /ts=([^,]+)/.exec(input.xSignature)?.[1];
  const v1 = /v1=([0-9a-f]{64})/i.exec(input.xSignature)?.[1];
  if (!ts || !v1) return false;
  const expected = crypto
    .createHmac('sha256', input.secret)
    .update(`id:${input.dataId};request-id:${input.xRequestId};ts:${ts};`)
    .digest('hex');
  return crypto.timingSafeEqual(Buffer.from(v1.toLowerCase(), 'hex'), Buffer.from(expected, 'hex'));
}

describe('billing helpers', () => {
  it('periodLabel', () => {
    expect(periodLabel('2027-01')).toBe('Enero 2027');
    expect(periodLabel('2026-12')).toBe('Diciembre 2026');
    expect(periodLabel('raro')).toBe('raro');
  });

  it('separa impagas (la más antigua primero) y pagas (la más reciente primero)', () => {
    const all = [
      inv('a', '2026-12-10', 'PAID'),
      inv('b', '2027-01-10', 'PENDING'),
      inv('c', '2026-11-10', 'OVERDUE'),
      inv('d', '2026-11-10', 'PAID'),
    ];
    expect(unpaidInvoices(all).map((i) => i.id)).toEqual(['c', 'b']);
    expect(paidInvoices(all).map((i) => i.id)).toEqual(['a', 'd']);
  });

  it('regla de acceso: 0 al día, 1 con aviso, 2+ bloqueado', () => {
    expect(accessRule(0).level).toBe('ok');
    expect(accessRule(1).level).toBe('notice');
    expect(accessRule(2).level).toBe('blocked');
    expect(accessRule(3).text).toContain('3 cuotas vencidas');
  });

  it('formatDayMonth', () => {
    expect(formatDayMonth(new Date(2026, 11, 3, 14).toISOString())).toBe('03/12');
  });
});

describe('firma del webhook simulado', () => {
  it('cumple el formato que valida la API con el mismo secreto', () => {
    const secret = 'secreto-de-prueba';
    const { headers, body } = buildSignedWebhook({
      externalId: 'sim-pay-1',
      status: 'approved',
      secret,
    });
    expect(JSON.parse(body)).toEqual({ data: { id: 'sim-pay-1' }, status: 'approved' });
    expect(
      verifyWebhookSignature({
        xSignature: headers['x-signature'],
        xRequestId: headers['x-request-id'],
        dataId: 'sim-pay-1',
        secret,
      }),
    ).toBe(true);
  });

  it('la API la rechaza con otro secreto o para otro pago', () => {
    const { headers } = buildSignedWebhook({
      externalId: 'sim-pay-1',
      status: 'approved',
      secret: 'a',
    });
    const base = { xSignature: headers['x-signature'], xRequestId: headers['x-request-id'] };
    expect(verifyWebhookSignature({ ...base, dataId: 'sim-pay-1', secret: 'b' })).toBe(false);
    expect(verifyWebhookSignature({ ...base, dataId: 'sim-pay-2', secret: 'a' })).toBe(false);
  });

  it('usa el secreto configurado o el mismo valor por defecto que la API', () => {
    expect(webhookSecret({ MP_WEBHOOK_SECRET: ' prod-secret ' })).toBe('prod-secret');
    expect(webhookSecret({})).toBe(DEFAULT_WEBHOOK_SECRET);
    expect(webhookSecret({ MP_WEBHOOK_SECRET: '  ' })).toBe(DEFAULT_WEBHOOK_SECRET);
  });
});
