'use client';

import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatDecimal } from '@/lib/home';
import type { Metric } from '@/lib/progress';

interface Point {
  date: string;
  value: number;
}

const shortDate = (key: string) => `${key.slice(8)}/${key.slice(5, 7)}/${key.slice(2, 4)}`;

/** Curva de peso o IMC. Usa las variables del tema, así cambia sola entre claro y oscuro. */
export function ProgressChart({ points, metric }: { points: Point[]; metric: Metric }) {
  const unit = metric === 'weight' ? ' kg' : '';
  const name = metric === 'weight' ? 'Peso' : 'IMC';
  const first = points[0]!;
  const last = points.at(-1)!;

  return (
    <div
      role="img"
      aria-label={`${name}: de ${formatDecimal(first.value)}${unit} a ${formatDecimal(last.value)}${unit} en ${points.length} controles`}
      className="h-64 w-full"
    >
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={points} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
          <CartesianGrid stroke="var(--gt-border)" vertical={false} />
          <XAxis
            dataKey="date"
            tickFormatter={shortDate}
            tick={{ fill: 'var(--gt-text-muted)', fontSize: 11 }}
            tickLine={false}
            axisLine={false}
            minTickGap={24}
          />
          {/* El eje se ajusta a los datos: arrancar en cero aplanaría la curva. */}
          <YAxis
            domain={[(min: number) => Math.floor(min) - 1, (max: number) => Math.ceil(max) + 1]}
            allowDecimals={false}
            tickFormatter={(v: number) => formatDecimal(v, 0)}
            tick={{ fill: 'var(--gt-text-muted)', fontSize: 11 }}
            tickLine={false}
            axisLine={false}
            width={44}
          />
          <Tooltip
            cursor={{ stroke: 'var(--gt-border-strong)' }}
            content={({ active, payload }) => {
              const point = payload?.[0]?.payload as Point | undefined;
              if (!active || !point) return null;
              return (
                <div className="rounded-[12px] border border-border bg-surface-muted px-3 py-2 font-mono shadow-lg">
                  <p className="text-[10px] text-text-muted">{shortDate(point.date)}</p>
                  <p className="text-sm text-text">
                    {formatDecimal(point.value)}
                    {unit}
                  </p>
                </div>
              );
            }}
          />
          <Area
            type="monotone"
            dataKey="value"
            stroke="var(--gt-accent-text)"
            strokeWidth={2}
            fill="var(--gt-accent-text)"
            fillOpacity={0.08}
            dot={{ r: 3, fill: 'var(--gt-accent-text)' }}
            isAnimationActive={false}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
