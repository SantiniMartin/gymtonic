'use client';

import Link from 'next/link';
import { Alert, Badge, cn } from '@/components/ui';
import { RESULT_BADGE, resultTitle, timeOf, type ScanResult } from '@/lib/access';
import { formatDate } from '@/lib/front-desk';

const RULES = [
  {
    code: '00 · Cuota al día',
    text: 'Ingreso inmediato. Aviso si vence en 5 días o menos.',
    result: 'ALLOWED',
  },
  { code: '01 · 1 cuota vencida', text: 'Ingresa con alerta en recepción.', result: 'WARNED' },
  {
    code: '02+ · 2 o más vencidas',
    text: 'Ingreso bloqueado hasta cobrar en caja.',
    result: 'DENIED',
  },
] as const;

const BORDER = {
  ALLOWED: 'border-accent/50',
  WARNED: 'border-warning-text/60',
  DENIED: 'border-danger-text/60',
};

export type Outcome =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'error'; message: string }
  | { kind: 'scan'; scan: ScanResult; debt: { summary: string; dueDates: string } | null };

/** Resultado del último escaneo y reglas de morosidad (Figma 18, 24 y 25). */
export function AccessResultCard({ outcome }: { outcome: Outcome }) {
  const scan = outcome.kind === 'scan' ? outcome.scan : null;

  return (
    <section
      aria-label="Resultado del ingreso"
      aria-live="assertive"
      className={cn(
        'flex flex-col gap-3.5 rounded-[16px] border-[1.5px] bg-surface p-7',
        scan ? BORDER[scan.result] : outcome.kind === 'error' ? BORDER.DENIED : 'border-border',
      )}
    >
      {outcome.kind === 'idle' && (
        <p className="py-6 text-center text-sm text-text-muted">
          Esperando un código para validar el ingreso.
        </p>
      )}
      {outcome.kind === 'loading' && (
        <p className="py-6 text-center text-sm text-text-muted">Validando…</p>
      )}
      {outcome.kind === 'error' && (
        <>
          <p className="font-display text-3xl font-medium text-text">No se pudo validar</p>
          <Alert variant="danger">{outcome.message}</Alert>
        </>
      )}

      {scan && outcome.kind === 'scan' && (
        <>
          <Badge variant={RESULT_BADGE[scan.result]} mono dot className="self-start">
            {scan.result} · {scan.unpaidInvoices}{' '}
            {scan.unpaidInvoices === 1 ? 'cuota vencida' : 'cuotas vencidas'} ·{' '}
            {timeOf(scan.scannedAt)} hs
          </Badge>
          <p className="font-display text-3xl leading-tight font-medium text-text">
            {resultTitle(scan)}
          </p>
          <p className="font-display text-xl font-medium text-text">
            {scan.member.firstName} {scan.member.lastName}
          </p>

          {scan.result === 'ALLOWED' ? (
            <>
              {scan.warning && <Alert variant="warning">{scan.warning}</Alert>}
              <p className="text-sm text-text-muted">
                {scan.nextDueDate
                  ? `Próximo vencimiento: ${formatDate(scan.nextDueDate)}.`
                  : 'No tiene cuotas pendientes.'}
              </p>
            </>
          ) : (
            <div
              className={cn(
                'flex flex-col gap-1.5 rounded-[10px] border px-4 py-3.5',
                scan.result === 'DENIED'
                  ? 'border-danger-text/55 bg-danger-bg text-danger-text'
                  : 'border-warning-text/55 bg-warning-bg text-warning-text',
              )}
            >
              <p className="text-sm font-medium">{outcome.debt?.summary ?? scan.reason}</p>
              {outcome.debt && (
                <p className="font-mono text-[11px] opacity-85">{outcome.debt.dueDates}</p>
              )}
            </div>
          )}

          {scan.duplicate && (
            <p className="text-xs text-text-muted">
              Ya se había registrado hace instantes: no se duplicó el ingreso.
            </p>
          )}

          {scan.result !== 'ALLOWED' && scan.unpaidInvoices > 0 && (
            <Link
              href={`/admin/payments?memberId=${scan.member.id}`}
              className={cn(
                'inline-flex h-12 items-center justify-center rounded-[8px] px-5 text-[13px] font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
                scan.result === 'DENIED'
                  ? 'bg-accent text-accent-fg hover:bg-accent-hover'
                  : 'border border-border-strong text-text hover:bg-surface-muted',
              )}
            >
              {scan.result === 'DENIED'
                ? 'Ir a cobrar cuota y desbloquear QR →'
                : 'Ir a cobrar la cuota →'}
            </Link>
          )}
        </>
      )}

      <div className="mt-1 flex flex-col gap-2 border-t border-border pt-3">
        <p className="font-mono text-[10px] text-text-muted uppercase">Reglas de morosidad</p>
        <ul className="flex flex-col gap-1.5">
          {RULES.map((rule) => (
            <li
              key={rule.code}
              className={cn(
                'flex flex-wrap justify-between gap-x-4 gap-y-0.5 text-[11px]',
                scan?.result === rule.result ? 'font-medium text-text' : 'text-text-muted',
              )}
            >
              <span className="font-mono">{rule.code}</span>
              <span>{rule.text}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
