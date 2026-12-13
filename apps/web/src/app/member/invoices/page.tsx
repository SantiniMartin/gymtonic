'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { CircleCheck, ShieldCheck } from 'lucide-react';
import { Alert, Badge, Button, Card, cn, Select } from '@/components/ui';
import { api, ApiError, describeApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import {
  accessRule,
  formatDayMonth,
  paidInvoices,
  periodLabel,
  unpaidInvoices,
  type Checkout,
  type CurrentPrice,
  type WebhookResult,
} from '@/lib/billing';
import { formatMoney, formatShortDate, summarizeMembership, type Invoice } from '@/lib/home';

const PAYMENT_METHODS = [
  { value: 'card', label: 'Tarjeta de débito / crédito' },
  { value: 'transfer', label: 'Transferencia bancaria' },
  { value: 'wallet', label: 'Billetera virtual' },
] as const;

const BANNER_STYLE = {
  ok: 'border-border text-text-muted',
  notice: 'border-warning-text/40 bg-warning-bg text-warning-text',
  blocked: 'border-danger-text/40 bg-danger-bg text-danger-text',
} as const;

/** Mis cuotas y estado de cuenta (Figma 09), con checkout de pago simulado. */
export default function MemberInvoicesPage() {
  const { user } = useAuth();
  const [invoices, setInvoices] = useState<Invoice[] | null>(null);
  const [price, setPrice] = useState<CurrentPrice | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [method, setMethod] = useState<string>(PAYMENT_METHODS[0].value);
  const [paying, setPaying] = useState(false);
  const [payError, setPayError] = useState<string | null>(null);
  const [paidPeriod, setPaidPeriod] = useState<string | null>(null);
  const [now] = useState(() => new Date());

  const load = useCallback(async () => {
    const [inv, pr] = await Promise.allSettled([
      api<Invoice[]>('/me/invoices'),
      api<CurrentPrice>('/prices/current'),
    ]);
    if (inv.status === 'fulfilled') {
      setInvoices(inv.value);
      setLoadError(null);
    } else {
      setLoadError(describeApiError(inv.reason, 'No se pudieron cargar tus cuotas.'));
    }
    setPrice(pr.status === 'fulfilled' ? pr.value : null);
  }, []);

  useEffect(() => {
    const id = setTimeout(() => void load(), 0);
    return () => clearTimeout(id);
  }, [load]);

  const unpaid = useMemo(() => (invoices ? unpaidInvoices(invoices) : []), [invoices]);
  const paid = useMemo(() => (invoices ? paidInvoices(invoices) : []), [invoices]);
  const membership = useMemo(
    () => (invoices ? summarizeMembership(invoices, now) : null),
    [invoices, now],
  );
  const selected = unpaid.find((i) => i.id === selectedId) ?? unpaid[0] ?? null;
  const rule = accessRule(membership?.overdueCount ?? 0);

  async function confirmPayment() {
    if (!selected || paying) return;
    setPaying(true);
    setPayError(null);
    setPaidPeriod(null);
    try {
      const checkout = await api<Checkout>(`/billing/invoices/${selected.id}/checkout`, {
        method: 'POST',
      });
      const result = await api<WebhookResult>('/billing/simulate', {
        method: 'POST',
        baseUrl: '',
        json: { externalId: checkout.externalId, invoiceId: selected.id },
      });
      if (result.status !== 'APPROVED') {
        setPayError('El pago fue rechazado. Probá de nuevo.');
      } else {
        setPaidPeriod(selected.period);
        setSelectedId(null);
      }
    } catch (err) {
      setPayError(paymentError(err));
    } finally {
      setPaying(false);
      await load();
    }
  }

  if (loadError) {
    return (
      <Page>
        <Alert variant="danger">{loadError}</Alert>
      </Page>
    );
  }
  if (!invoices) {
    return (
      <Page>
        <p className="py-16 text-center text-sm text-text-muted">Cargando tus cuotas…</p>
      </Page>
    );
  }

  return (
    <Page>
      <header className="md:pr-40">
        <h1 className="font-display text-3xl font-medium tracking-[-0.02em] text-text sm:text-4xl">
          Mis cuotas y estado de cuenta
        </h1>
        <p className="mt-1.5 text-sm text-text-muted">
          Consultá tus mensualidades y mantené tu membresía al día.
        </p>
      </header>

      <div
        role="status"
        data-testid="access-banner"
        className={cn(
          'mt-6 flex flex-col gap-1 rounded-[10px] border px-4 py-3 text-sm sm:flex-row sm:items-center sm:gap-4',
          BANNER_STYLE[rule.level],
        )}
      >
        <span className="font-mono text-[11px] tracking-[0.08em] uppercase">
          Información de acceso
        </span>
        <span>{rule.text}</span>
        <span className="text-xs opacity-80 sm:ml-auto">
          0 al día · 1 ingreso con aviso · 2 o más, acceso bloqueado
        </span>
      </div>

      {paidPeriod && (
        <Alert variant="success" className="mt-4" role="status">
          ¡Pago acreditado! La cuota de {periodLabel(paidPeriod)} figura como pagada y tu pase de
          ingreso ya está actualizado.
        </Alert>
      )}

      <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1fr)_380px]">
        <Card padding="lg" className="flex min-w-0 flex-col gap-5">
          <div>
            <h2 className="font-display text-xl font-medium text-text">Mis mensualidades</h2>
            <p className="mt-2 font-mono text-xs text-text-secondary">
              {price
                ? `Valor vigente de la cuota: ${formatMoney(price.amount)} / mes`
                : 'No se pudo consultar el valor vigente de la cuota.'}
            </p>
          </div>

          {unpaid.length === 0 ? (
            <div className="flex items-center gap-3 rounded-[14px] border border-border bg-surface-inset p-5">
              <CircleCheck aria-hidden="true" className="size-6 shrink-0 text-accent-text" />
              <div>
                <p className="font-medium text-text">No tenés cuotas pendientes</p>
                <p className="text-sm text-text-muted">Tu membresía está al día. ¡A entrenar!</p>
              </div>
            </div>
          ) : (
            <ul className="flex flex-col gap-3">
              {unpaid.map((inv) => {
                const overdue = inv.status === 'OVERDUE';
                const active = selected?.id === inv.id;
                return (
                  <li
                    key={inv.id}
                    className={cn(
                      'flex flex-wrap items-center justify-between gap-4 rounded-[14px] border bg-surface-inset p-5',
                      active ? 'border-accent/60' : 'border-border',
                    )}
                  >
                    <div className="min-w-0">
                      <Badge variant={overdue ? 'danger' : 'warning'} size="sm" dot>
                        {overdue ? 'Vencida' : 'Pendiente'}
                      </Badge>
                      <p className="mt-2 font-display text-xl font-medium text-text">
                        {periodLabel(inv.period)}
                      </p>
                      <p className="mt-0.5 text-xs text-text-muted">
                        Vencimiento: {formatShortDate(inv.dueDate)}
                      </p>
                    </div>
                    <div className="flex flex-col items-end gap-3">
                      <p className="font-mono text-3xl font-medium tracking-tight text-text">
                        {formatMoney(inv.amount)}
                      </p>
                      <Button
                        variant={active ? 'primary' : 'secondary'}
                        onClick={() => {
                          setSelectedId(inv.id);
                          setPayError(null);
                          setPaidPeriod(null);
                        }}
                        aria-label={`Pagar ahora la cuota de ${periodLabel(inv.period)}`}
                      >
                        Pagar ahora →
                      </Button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}

          <div className="overflow-x-auto rounded-[14px] border border-border">
            <table className="w-full min-w-[480px] text-left text-sm">
              <caption className="sr-only">Cuotas abonadas</caption>
              <thead>
                <tr className="border-b border-border font-mono text-[11px] tracking-[0.08em] text-text-muted uppercase">
                  <th scope="col" className="px-4 py-3 font-normal">
                    Período
                  </th>
                  <th scope="col" className="px-4 py-3 font-normal">
                    Vencimiento
                  </th>
                  <th scope="col" className="px-4 py-3 font-normal">
                    Importe
                  </th>
                  <th scope="col" className="px-4 py-3 font-normal">
                    Estado
                  </th>
                </tr>
              </thead>
              <tbody>
                {paid.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-4 py-6 text-center text-text-muted">
                      Todavía no tenés cuotas abonadas.
                    </td>
                  </tr>
                ) : (
                  paid.map((inv) => (
                    <tr key={inv.id} className="border-b border-border last:border-0">
                      <td className="px-4 py-3.5 text-text">{periodLabel(inv.period)}</td>
                      <td className="px-4 py-3.5 font-mono text-xs text-text-secondary">
                        {formatShortDate(inv.dueDate)}
                      </td>
                      <td className="px-4 py-3.5 font-mono text-xs text-text-secondary">
                        {formatMoney(inv.amount)}
                      </td>
                      <td className="px-4 py-3.5 text-text-secondary">
                        Pagada{inv.paidAt ? ` (${formatDayMonth(inv.paidAt)})` : ''}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </Card>

        <aside aria-label="Checkout de pago">
          <Card padding="lg" className="flex flex-col gap-4 lg:sticky lg:top-6">
            <div>
              <p className="font-mono text-[11px] tracking-[0.08em] text-text-muted uppercase">
                Práctica · sin cargo real
              </p>
              <h2 className="mt-2 font-display text-2xl font-medium text-text">Checkout de pago</h2>
              {selected && (
                <p className="mt-1 text-sm text-text-muted">{periodLabel(selected.period)}</p>
              )}
            </div>

            {!selected ? (
              <p className="rounded-[10px] border border-border p-4 text-sm text-text-muted">
                Cuando tengas una cuota pendiente o vencida, podés pagarla desde acá.
              </p>
            ) : (
              <>
                <dl className="flex flex-col gap-3 rounded-[10px] border border-border bg-surface-inset p-4 text-sm">
                  <div>
                    <dt className="text-xs text-text-muted">Concepto</dt>
                    <dd className="text-text">Membresía · {selected.period}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-text-muted">Socio</dt>
                    <dd className="text-text">{user?.fullName ?? '—'}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-text-muted">Total a abonar</dt>
                    <dd
                      className="font-mono text-3xl font-medium tracking-tight text-text"
                      data-testid="checkout-total"
                    >
                      {formatMoney(selected.amount)} ARS
                    </dd>
                  </div>
                </dl>

                <Select
                  label="Medio de pago simulado"
                  value={method}
                  onChange={(e) => setMethod(e.target.value)}
                  options={PAYMENT_METHODS}
                />

                {payError && (
                  <Alert variant="danger" role="alert">
                    {payError}
                  </Alert>
                )}

                <Button size="lg" fullWidth loading={paying} onClick={() => void confirmPayment()}>
                  Confirmar pago simulado de {formatMoney(selected.amount)}
                </Button>
                <p className="flex items-start gap-2 text-xs text-text-muted">
                  <ShieldCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                  Sin cargo real. Dispara el webhook firmado HMAC-SHA256 y habilita tu QR
                  automáticamente.
                </p>
              </>
            )}
          </Card>
        </aside>
      </div>
    </Page>
  );
}

function paymentError(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.status === 409) return 'Esa cuota ya está pagada.';
    if (err.code === 'WEBHOOK_SIGNATURE_INVALID') {
      return 'No se pudo acreditar el pago: la firma del webhook no coincide con la de la API (revisá MP_WEBHOOK_SECRET en el web).';
    }
  }
  return describeApiError(err, 'No se pudo completar el pago. Probá de nuevo.');
}

function Page({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto w-full max-w-[1280px] px-4 py-6 sm:px-6 lg:px-10 lg:py-10">
      {children}
    </div>
  );
}
