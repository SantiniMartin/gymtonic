'use client';

import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Card } from '@/components/ui';
import type { DashboardMonth } from '@/lib/dashboard';
import { money } from '@/lib/front-desk';

const MONTHS = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];

const monthLabel = (period: string) => MONTHS[Number(period.slice(5, 7)) - 1] ?? period;

/** Ingresos por cuotas vs. nómina. El mes actual (el último) resalta con el acento Lima Volt. */
export function IncomePayrollChart({ months }: { months: DashboardMonth[] }) {
  const data = months.map((m) => ({
    label: monthLabel(m.period),
    income: m.income,
    payroll: m.payroll,
  }));
  const lastIndex = data.length - 1;

  return (
    <Card padding="lg" className="flex flex-col gap-4">
      <h2 className="font-display text-lg font-medium text-text">Ingresos por cuotas vs. nómina</h2>
      <div className="h-72 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} barGap={4}>
            <CartesianGrid stroke="var(--gt-border)" vertical={false} />
            <XAxis
              dataKey="label"
              tickLine={false}
              axisLine={false}
              tick={{ fill: 'var(--gt-text-muted)', fontSize: 12 }}
            />
            <YAxis
              tickLine={false}
              axisLine={false}
              width={56}
              tick={{ fill: 'var(--gt-text-muted)', fontSize: 12 }}
              tickFormatter={(v: number) => `${Math.round(v / 1000)}k`}
            />
            <Tooltip
              cursor={{ fill: 'var(--gt-surface-muted)' }}
              contentStyle={{
                background: 'var(--gt-surface-alt)',
                border: '1px solid var(--gt-border-strong)',
                borderRadius: 8,
                color: 'var(--gt-text)',
              }}
              labelStyle={{ color: 'var(--gt-text-secondary)' }}
              formatter={(value) => money(Number(value))}
            />
            <Legend wrapperStyle={{ color: 'var(--gt-text-muted)', fontSize: 12 }} />
            <Bar
              dataKey="income"
              name="Ingresos por cuotas"
              fill="var(--gt-text-muted)"
              radius={[4, 4, 0, 0]}
            >
              {data.map((d, i) => (
                <Cell
                  key={d.label + i}
                  fill={i === lastIndex ? 'var(--gt-accent)' : 'var(--gt-text-muted)'}
                />
              ))}
            </Bar>
            <Bar dataKey="payroll" name="Nómina" fill="var(--gt-info-text)" radius={[4, 4, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </Card>
  );
}
