'use client';

import { useState, type FormEvent } from 'react';
import { Alert, Button, Modal } from '@/components/ui';
import { api } from '@/lib/api';
import { periodLabel } from '@/lib/billing';
import { METHOD_LABELS, money, type AccountPayment } from '@/lib/front-desk';
import { userErrorMessage } from '@/lib/users';

const MAX_REASON = 500;

interface Props {
  payment: AccountPayment;
  memberName: string;
  onClose: () => void;
  onDone: () => void;
}

/** Reintegro total de un pago, con motivo obligatorio para la auditoría (Figma 27). */
export function RefundModal({ payment, memberName, onClose, onDone }: Props) {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api(`/admin/payments/${payment.id}/refund`, {
        method: 'POST',
        json: { reason: reason.trim() },
      });
      onDone();
    } catch (err) {
      setError(userErrorMessage(err, 'No se pudo registrar el reintegro.'));
      setBusy(false);
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title="Registrar reintegro de pago"
      subtitle="Revierte un pago abonado dejando constancia del motivo."
    >
      <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-4">
        <div className="rounded-[10px] border border-warning-text/45 bg-warning-bg px-4 py-3">
          <p className="font-mono text-[10px] text-warning-text uppercase">
            Pago seleccionado · {memberName}
          </p>
          <p className="mt-1 font-display text-lg font-medium text-text">
            Cuota {periodLabel(payment.period)} · {money(payment.amount)} ·{' '}
            {METHOD_LABELS[payment.method] ?? payment.method}
          </p>
          <p className="mt-1 text-xs text-text-muted">
            Se devuelve el total y la cuota vuelve a quedar impaga.
          </p>
        </div>
        <label className="flex flex-col gap-1.5 text-xs font-medium text-text">
          Motivo del reintegro (se guarda en Auditoría) *
          <textarea
            rows={3}
            maxLength={MAX_REASON}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            required
            className="rounded-[8px] border border-border bg-field px-3.5 py-2.5 text-sm font-normal text-text focus:border-accent focus:outline-none"
          />
        </label>
        {error && <Alert variant="danger">{error}</Alert>}
        <Button type="submit" size="lg" fullWidth loading={busy} disabled={!reason.trim()}>
          Confirmar reintegro
        </Button>
      </form>
    </Modal>
  );
}
