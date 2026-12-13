import Link from 'next/link';
import { Card } from '@/components/ui';
import {
  PORTFOLIO_STATUSES,
  type MemberPaymentStatus,
  type PortfolioCounts,
} from '@/lib/dashboard';

const STATUS_INFO: Record<MemberPaymentStatus, { label: string; bar: string }> = {
  UP_TO_DATE: { label: 'Al día', bar: 'bg-success-text' },
  DUE_SOON: { label: 'Vence en ≤5 días', bar: 'bg-info-text' },
  DEBT_ONE: { label: 'Adeuda 1 cuota', bar: 'bg-warning-text' },
  DEBT_TWO_OR_MORE: { label: 'Bloqueados · 2+ cuotas', bar: 'bg-danger-text' },
};

const SHORTCUTS = [
  { href: '/admin/payments', label: 'Pagos' },
  { href: '/admin/payroll', label: 'Nómina' },
  { href: '/admin/access', label: 'Accesos' },
] as const;

/** Distribución de la cartera de socios por estado de pagos. */
export function PortfolioCard({ counts }: { counts: PortfolioCounts | null }) {
  const total = counts ? PORTFOLIO_STATUSES.reduce((sum, s) => sum + counts[s], 0) : 0;

  return (
    <Card padding="lg" className="flex flex-col gap-5">
      <h2 className="font-display text-lg font-medium text-text">Estado de cartera</h2>

      <ul className="flex flex-col gap-4">
        {PORTFOLIO_STATUSES.map((status) => {
          const count = counts?.[status] ?? 0;
          const percent = total > 0 ? (count / total) * 100 : 0;
          const info = STATUS_INFO[status];
          return (
            <li key={status} className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between text-[13px]">
                <span className="text-text-secondary">{info.label}</span>
                <span className="font-mono text-text">{counts ? count : '—'}</span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-surface-muted">
                <div
                  className={`h-full rounded-full ${info.bar}`}
                  style={{ width: `${percent}%` }}
                />
              </div>
            </li>
          );
        })}
      </ul>

      <nav className="flex flex-wrap gap-4 border-t border-border pt-4 text-sm">
        {SHORTCUTS.map((s) => (
          <Link key={s.href} href={s.href} className="text-accent-text hover:underline">
            {s.label} →
          </Link>
        ))}
      </nav>
    </Card>
  );
}
