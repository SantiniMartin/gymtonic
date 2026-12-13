'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { Alert, Badge, Button, Input, Modal } from '@/components/ui';
import { api } from '@/lib/api';
import { formatDate, money, priceState, utcToday, type Price } from '@/lib/front-desk';
import { userErrorMessage } from '@/lib/users';

const STATE_BADGE = {
  current: { variant: 'accent', label: 'Vigente hoy' },
  scheduled: { variant: 'info', label: 'Programada' },
  previous: { variant: 'neutral', label: 'Anterior' },
} as const;

interface Props {
  current: Price | null;
  onClose: () => void;
  onSaved: (price: Price) => void;
}

/** Nueva tarifa mensual e historial (Figma 27). */
export function PriceModal({ current, onClose, onSaved }: Props) {
  const [history, setHistory] = useState<Price[] | null>(null);
  const [amount, setAmount] = useState('');
  const [today] = useState(() => utcToday());
  const [validFrom, setValidFrom] = useState(today);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let stale = false;
    api<Price[]>('/admin/prices')
      .then((prices) => {
        if (!stale) setHistory(prices);
      })
      .catch(() => {
        if (!stale) setError('No se pudo cargar el historial de tarifas.');
      });
    return () => {
      stale = true;
    };
  }, []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      onSaved(
        await api<Price>('/admin/prices', {
          method: 'POST',
          json: { amount: Number(amount), validFrom },
        }),
      );
    } catch (err) {
      setError(userErrorMessage(err, 'No se pudo guardar la tarifa.'));
      setBusy(false);
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title="Actualizar precio de cuota mensual"
      subtitle="Aplica a las nuevas cuotas emitidas desde la fecha seleccionada."
    >
      <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <Input
            label="Nuevo valor mensual ($ ARS)"
            type="number"
            min={0.01}
            step="0.01"
            mono
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            required
          />
          <Input
            label="Vigente desde"
            type="date"
            min={today}
            mono
            value={validFrom}
            onChange={(e) => setValidFrom(e.target.value)}
            required
          />
        </div>
        {error && <Alert variant="danger">{error}</Alert>}
        <Button type="submit" size="lg" fullWidth loading={busy}>
          Guardar nueva tarifa
        </Button>
      </form>

      <div className="mt-4 rounded-[12px] border border-border bg-surface-inset px-4 py-3">
        <h3 className="font-mono text-[11px] font-medium text-text-muted uppercase">
          Historial de tarifas
        </h3>
        {!history ? (
          <p className="py-3 text-xs text-text-muted">Cargando…</p>
        ) : history.length === 0 ? (
          <p className="py-3 text-xs text-text-muted">Todavía no hay tarifas cargadas.</p>
        ) : (
          <ul aria-label="Historial de tarifas" className="mt-2">
            {history.map((price) => {
              const badge = STATE_BADGE[priceState(price, current?.id ?? null, today)];
              return (
                <li
                  key={price.id}
                  className="flex items-center justify-between gap-3 border-t border-border py-2 text-xs"
                >
                  <span className="min-w-0 flex-1">Desde {formatDate(price.validFrom)}</span>
                  <span className="font-mono font-medium">{money(price.amount)} / mes</span>
                  <Badge size="sm" mono variant={badge.variant}>
                    {badge.label}
                  </Badge>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </Modal>
  );
}
