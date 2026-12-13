'use client';

import { useEffect, useState } from 'react';
import { IncomePayrollChart } from '@/components/admin/IncomePayrollChart';
import { PortfolioCard } from '@/components/admin/PortfolioCard';
import { Alert, Card } from '@/components/ui';
import {
  fetchDashboard,
  fetchPortfolio,
  lastMonthsRange,
  type Dashboard,
  type PortfolioCounts,
} from '@/lib/dashboard';
import { money } from '@/lib/front-desk';
import { periodName } from '@/lib/shifts';
import { userErrorMessage } from '@/lib/users';
import { ExportReport } from '@/components/admin/ExportReport';

type Result = { data: Dashboard } | { error: string };

function Kpi({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <Card padding="lg" className="flex flex-col gap-4">
      <dt className="text-[13px] text-text-muted">{label}</dt>
      <dd className="font-mono text-[28px] leading-tight text-text">{value}</dd>
      <dd className="font-mono text-xs text-text-muted">{hint}</dd>
    </Card>
  );
}

/** Dashboard administrativo (Figma 14). */
export default function AdminDashboardPage() {
  const [result, setResult] = useState<Result | null>(null);
  const [portfolio, setPortfolio] = useState<PortfolioCounts | null>(null);
  const [portfolioError, setPortfolioError] = useState<string | null>(null);

  useEffect(() => {
    let stale = false;
    const { from, to } = lastMonthsRange(6);
    fetchDashboard(from, to)
      .then((data) => {
        if (!stale) setResult({ data });
      })
      .catch((err: unknown) => {
        if (!stale) {
          setResult({ error: userErrorMessage(err, 'No se pudo cargar el dashboard.') });
        }
      });
    fetchPortfolio()
      .then((counts) => {
        if (!stale) setPortfolio(counts);
      })
      .catch((err: unknown) => {
        if (!stale) {
          setPortfolioError(userErrorMessage(err, 'No se pudo cargar el estado de cartera.'));
        }
      });
    return () => {
      stale = true;
    };
  }, []);

  const data = result && 'data' in result ? result.data : null;
  const error = result && 'error' in result ? result.error : null;
  const current = data?.monthly.at(-1) ?? null;

  return (
    <section className="flex min-h-dvh w-full flex-col gap-6 px-4 py-6 md:px-8 lg:px-10 lg:py-9">
      <header className="flex flex-wrap items-center justify-between gap-4 pr-12 md:pr-32">
        <div>
          <h1 className="font-display text-[28px] leading-tight font-medium tracking-[-0.02em] text-text lg:text-4xl">
            Rendimiento del gimnasio
          </h1>
          <p className="mt-1.5 text-sm text-text-muted">
            Ingresos, socios y estado de cartera de los últimos 6 meses.
          </p>
        </div>
        <ExportReport />
      </header>

      {error && <Alert variant="danger">{error}</Alert>}
      {portfolioError && <Alert variant="danger">{portfolioError}</Alert>}

      <dl className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4 md:gap-5">
        <Kpi
          label="Ingresos del mes"
          value={current ? money(current.income) : '—'}
          hint={current ? periodName(current.period) : ''}
        />
        <Kpi
          label="Socios activos"
          value={data ? String(data.members.active) : '—'}
          hint={data ? `+${data.members.new} altas · ${data.members.left} bajas` : ''}
        />
        <Kpi
          label="Socios con deuda"
          value={data ? String(data.delinquency.members) : '—'}
          hint={data ? `${money(data.delinquency.amountOwed)} adeudados` : ''}
        />
        <Kpi
          label="Ingresos vs. nómina"
          value={current ? money(current.balance) : '—'}
          hint={current ? `Nómina ${money(current.payroll)}` : ''}
        />
      </dl>

      <div className="grid gap-4 lg:grid-cols-[2fr_1fr] md:gap-5">
        {data && <IncomePayrollChart months={data.monthly} />}
        <PortfolioCard counts={portfolio} />
      </div>
    </section>
  );
}
