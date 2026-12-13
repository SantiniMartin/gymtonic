'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { RefundModal } from '@/components/admin/RefundModal';
import { Alert, Button, Input, Select } from '@/components/ui';
import { api, describeApiError } from '@/lib/api';
import { periodLabel, unpaidInvoices } from '@/lib/billing';
import {
  BLOCKED_FROM,
  formatDate,
  invoiceLabel,
  isOverdue,
  METHOD_LABELS,
  money,
  type AccountPayment,
  type ManualMethod,
  type MemberAccount,
} from '@/lib/front-desk';
import { localDateKey } from '@/lib/home';
import { userErrorMessage } from '@/lib/users';

interface Props {
  memberId: string;
  /** Cambia cuando hay que volver a pedir la cuenta. */
  version: number;
  onChanged: (message: string) => void;
}

/** Cuenta corriente del socio: cobro en caja e historial de pagos (Figma 16). */
export function AccountPanel({ memberId, version, onChanged }: Props) {
  const key = `${memberId}#${version}`;
  const [result, setResult] = useState<
    ({ key: string } & ({ account: MemberAccount } | { error: string })) | null
  >(null);

  useEffect(() => {
    let stale = false;
    api<MemberAccount>(`/admin/members/${memberId}/account`)
      .then((account) => {
        if (!stale) setResult({ key, account });
      })
      .catch((err: unknown) => {
        if (!stale) {
          setResult({ key, error: describeApiError(err, 'No se pudo cargar la cuenta.') });
        }
      });
    return () => {
      stale = true;
    };
  }, [memberId, key]);

  if (result?.key !== key) {
    return <p className="py-10 text-center text-sm text-text-muted">Cargando la cuenta…</p>;
  }
  if ('error' in result) return <Alert variant="danger">{result.error}</Alert>;
  // Se vuelve a montar con cada recarga: la selección de cuotas arranca de cero.
  return <AccountDetail key={key} account={result.account} onChanged={onChanged} />;
}

function AccountDetail({
  account,
  onChanged,
}: {
  account: MemberAccount;
  onChanged: (message: string) => void;
}) {
  const [today] = useState(() => localDateKey(new Date()));
  const unpaid = unpaidInvoices(account.invoices);
  const name = `${account.member.firstName} ${account.member.lastName}`;

  // Arranca marcada la deuda más antigua.
  const [selected, setSelected] = useState<string[]>(() => unpaid.slice(0, 1).map((i) => i.id));
  const [method, setMethod] = useState<ManualMethod>('CASH');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [refunding, setRefunding] = useState<AccountPayment | null>(null);
  const closeRefund = useCallback(() => setRefunding(null), []);

  const chosen = unpaid.filter((i) => selected.includes(i.id));
  const total = chosen.reduce((sum, i) => sum + i.amount, 0);
  const overdue = account.summary.overdueInvoicesCount;
  const overdueAfter = overdue - chosen.filter((i) => isOverdue(i, today)).length;
  const blocked = overdue >= BLOCKED_FROM;
  const unlocks = blocked && overdueAfter < BLOCKED_FROM;

  const paid = account.payments.filter((p) => p.status === 'APPROVED');
  const refunded = account.payments.filter((p) => p.status === 'REFUNDED');

  const toggle = (id: string) =>
    setSelected((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]));

  async function charge(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api('/admin/payments/manual', {
        method: 'POST',
        json: { invoiceIds: chosen.map((i) => i.id), method, notes: notes.trim() || null },
      });
      onChanged(`Pago de ${money(total)} registrado para ${name}.`);
    } catch (err) {
      setError(userErrorMessage(err, 'No se pudo registrar el pago.'));
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-3.5">
      <div>
        <p className="text-[11px] tracking-[0.06em] text-text-muted uppercase">
          {blocked
            ? 'Acceso actualmente bloqueado'
            : overdue > 0
              ? 'Acceso habilitado con aviso'
              : 'Acceso habilitado'}
        </p>
        <h2 className="font-display text-xl leading-tight font-medium text-text">
          Cuenta corriente · {name}
        </h2>
      </div>

      {unpaid.length === 0 ? (
        <Alert variant="success">No tiene cuotas pendientes.</Alert>
      ) : (
        <form onSubmit={(e) => void charge(e)} className="flex flex-col gap-3.5">
          <fieldset className="rounded-[10px] border border-border bg-surface-inset px-4">
            <legend className="sr-only">Cuotas a cobrar</legend>
            {unpaid.map((invoice) => (
              <label
                key={invoice.id}
                className="flex cursor-pointer items-center gap-2.5 py-3.5 text-[13px] text-text"
              >
                <input
                  type="checkbox"
                  checked={selected.includes(invoice.id)}
                  onChange={() => toggle(invoice.id)}
                  className="size-4 accent-[var(--color-accent)]"
                />
                <span className="min-w-0 flex-1">{invoiceLabel(invoice, today)}</span>
                <span className="font-mono text-sm">{money(invoice.amount)}</span>
              </label>
            ))}
          </fieldset>

          <div className="grid gap-3.5 sm:grid-cols-2">
            <Select
              label="Medio en recepción"
              value={method}
              onChange={(e) => setMethod(e.target.value as ManualMethod)}
              options={[
                { value: 'CASH', label: 'Efectivo (CASH)' },
                { value: 'TRANSFER', label: 'Transferencia (TRANSFER)' },
              ]}
            />
            <Input label="Importe a recibir" value={money(total)} readOnly mono />
          </div>
          <Input
            label="Comprobante / nota opcional"
            maxLength={500}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />

          {blocked && chosen.length > 0 && !unlocks && (
            <Alert variant="warning">Con esta selección el acceso sigue bloqueado.</Alert>
          )}
          {error && <Alert variant="danger">{error}</Alert>}

          <Button type="submit" size="lg" fullWidth loading={busy} disabled={chosen.length === 0}>
            {unlocks ? 'Registrar pago manual y desbloquear QR' : 'Registrar pago manual'}
          </Button>
        </form>
      )}

      <div className="flex items-center justify-between gap-3">
        <span className="text-[11px] tracking-[0.06em] text-text-muted uppercase">Deuda total</span>
        <span className="font-mono text-sm text-text">{money(account.summary.balance)}</span>
      </div>

      <details open className="border-t border-border pt-3.5">
        <summary className="cursor-pointer text-xs font-medium text-text">
          Últimos pagos abonados ({paid.length})
        </summary>
        {paid.length === 0 ? (
          <p className="mt-2 text-xs text-text-muted">Sin pagos registrados.</p>
        ) : (
          <ul aria-label="Pagos abonados" className="mt-2 flex flex-col gap-2">
            {paid.slice(0, 6).map((payment) => (
              <li
                key={payment.id}
                className="flex items-center justify-between gap-2 rounded-[8px] border border-border bg-surface-inset px-3 py-2 text-[11px]"
              >
                <span className="min-w-0 font-mono text-text">
                  {periodLabel(payment.period)} · {money(payment.amount)} ·{' '}
                  {METHOD_LABELS[payment.method] ?? payment.method} ·{' '}
                  {formatDate(localDateKey(new Date(payment.createdAt)))}
                </span>
                <button
                  type="button"
                  onClick={() => setRefunding(payment)}
                  aria-label={`Reintegrar ${periodLabel(payment.period)}`}
                  className="cursor-pointer font-medium text-warning-text hover:underline focus-visible:outline-2 focus-visible:outline-accent"
                >
                  Reintegrar
                </button>
              </li>
            ))}
          </ul>
        )}
        {refunded.length > 0 && (
          <p className="mt-2 text-xs text-text-muted">
            Reintegrados:{' '}
            {refunded.map((p) => `${periodLabel(p.period)} (${money(p.amount)})`).join(', ')}
          </p>
        )}
      </details>

      {refunding && (
        <RefundModal
          payment={refunding}
          memberName={name}
          onClose={closeRefund}
          onDone={() => onChanged(`Reintegro registrado para ${name}.`)}
        />
      )}
    </div>
  );
}
