'use client';

import { useEffect, useState } from 'react';
import { Alert, Badge, Card, Select } from '@/components/ui';
import { api, describeApiError } from '@/lib/api';
import { money } from '@/lib/front-desk';
import {
  hoursText,
  periodEnd,
  periodName,
  recentPeriods,
  type Payroll,
  type Salary,
} from '@/lib/shifts';

type Result = { period: string } & ({ salary: Salary } | { error: string });

function Kpi({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <Card padding="lg" className="flex flex-col gap-4">
      <dt className="text-[13px] text-text-muted">{label}</dt>
      <dd className="font-mono text-[28px] leading-tight text-text">{value}</dd>
      <dd className="font-mono text-xs text-text-muted">{hint}</dd>
    </Card>
  );
}

const paidOn = (iso: string | null) => {
  if (!iso) return '';
  const d = new Date(iso);
  return ` (${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')})`;
};

/** Mi salario y liquidaciones (Figma 13). */
export default function TrainerSalaryPage() {
  const [periods] = useState(() => recentPeriods(new Date()));
  const current = periods[0]!;
  const [period, setPeriod] = useState(current);
  const [result, setResult] = useState<Result | null>(null);
  const [payrolls, setPayrolls] = useState<Payroll[] | null>(null);
  const [payrollError, setPayrollError] = useState<string | null>(null);

  useEffect(() => {
    let stale = false;
    api<Salary>(`/trainer/salary?period=${period}`)
      .then((salary) => {
        if (!stale) setResult({ period, salary });
      })
      .catch((err: unknown) => {
        if (!stale) {
          setResult({ period, error: describeApiError(err, 'No se pudo calcular el salario.') });
        }
      });
    return () => {
      stale = true;
    };
  }, [period]);

  useEffect(() => {
    let stale = false;
    api<Payroll[]>('/trainer/payrolls')
      .then((list) => {
        if (!stale) setPayrolls(list);
      })
      .catch((err: unknown) => {
        if (!stale) setPayrollError(describeApiError(err, 'No se pudieron cargar las nóminas.'));
      });
    return () => {
      stale = true;
    };
  }, []);

  const loaded = result?.period === period ? result : null;
  const salary = loaded && 'salary' in loaded ? loaded.salary : null;
  const month = periodName(period).split(' ')[0]!.toLowerCase();

  return (
    <section className="flex min-h-dvh w-full flex-col gap-6 px-4 py-6 md:px-8 lg:px-10 lg:py-9">
      <header className="flex flex-wrap items-center justify-between gap-4 pr-12 md:pr-32">
        <div>
          <h1 className="font-display text-[28px] leading-tight font-medium tracking-[-0.02em] text-text lg:text-4xl">
            Mi salario y liquidaciones
          </h1>
          <p className="mt-1.5 text-sm text-text-muted">
            Cálculo en tiempo real según tus horas fichadas y socios activos asignados.
          </p>
        </div>
        <div className="w-56">
          <Select
            aria-label="Período"
            mono
            value={period}
            onChange={(e) => setPeriod(e.target.value)}
            options={periods.map((p) => ({ value: p, label: periodName(p) }))}
          />
        </div>
      </header>

      {loaded && 'error' in loaded ? (
        <Alert variant="danger">{loaded.error}</Alert>
      ) : (
        <>
          <dl className="grid gap-4 md:grid-cols-3 md:gap-6" aria-busy={!salary}>
            <Kpi
              label={`Estimado total ${month}`}
              value={salary ? money(salary.total) : '…'}
              hint={
                period === current ? `En curso · Cierra el ${periodEnd(period)}` : 'Mes cerrado'
              }
            />
            <Kpi
              label="Subtotal por horas"
              value={salary ? money(salary.hoursAmount) : '…'}
              hint={
                salary
                  ? `${hoursText(salary.hoursWorked)} × ${money(salary.hourlyRate)} / hora`
                  : ''
              }
            />
            <Kpi
              label="Subtotal por alumnos"
              value={salary ? money(salary.studentsAmount) : '…'}
              hint={
                salary
                  ? `${salary.studentsCount} ${salary.studentsCount === 1 ? 'alumno activo' : 'alumnos activos'} × ${money(salary.perStudentRate)}`
                  : ''
              }
            />
          </dl>
          <p className="text-xs text-text-muted">
            Es una estimación con las tarifas y los alumnos actuales. El importe definitivo es el de
            la nómina que emite Administración.
          </p>
        </>
      )}

      <Card padding="lg" className="flex flex-col gap-4">
        <div>
          <h2 className="font-display text-[22px] font-medium text-text">
            Histórico de nóminas liquidadas
          </h2>
          <p className="mt-1 text-[13px] text-text-muted">Recibos emitidos por Administración</p>
        </div>
        {payrollError ? (
          <Alert variant="danger">{payrollError}</Alert>
        ) : !payrolls ? (
          <p className="py-8 text-center text-sm text-text-muted">Cargando nóminas…</p>
        ) : payrolls.length === 0 ? (
          <p className="py-8 text-center text-sm text-text-muted">
            Todavía no tenés nóminas emitidas.
          </p>
        ) : (
          <table className="w-full text-left text-[13px]">
            <thead className="text-[11px] text-text-muted uppercase">
              <tr className="border-b border-border">
                <th className="py-3 pr-3 font-normal">Período</th>
                <th className="hidden py-3 pr-3 font-normal sm:table-cell">Horas</th>
                <th className="hidden py-3 pr-3 font-normal sm:table-cell">Alumnos</th>
                <th className="hidden py-3 pr-3 font-normal lg:table-cell">Monto horas</th>
                <th className="hidden py-3 pr-3 font-normal lg:table-cell">Monto alumnos</th>
                <th className="py-3 pr-3 font-normal">Total neto</th>
                <th className="py-3 font-normal">Estado</th>
              </tr>
            </thead>
            <tbody className="font-mono text-text">
              {[...payrolls]
                .sort((a, b) => b.period.localeCompare(a.period))
                .map((p) => (
                  <tr key={p.id} className="border-b border-border">
                    <td className="py-4 pr-3">{p.period}</td>
                    <td className="hidden py-4 pr-3 sm:table-cell">{hoursText(p.hoursWorked)}</td>
                    <td className="hidden py-4 pr-3 sm:table-cell">{p.studentsCount}</td>
                    <td className="hidden py-4 pr-3 lg:table-cell">{money(p.hoursAmount)}</td>
                    <td className="hidden py-4 pr-3 lg:table-cell">{money(p.studentsAmount)}</td>
                    <td className="py-4 pr-3">{money(p.total)}</td>
                    <td className="py-4 font-sans">
                      <Badge size="sm" variant={p.status === 'PAID' ? 'accent' : 'warning'}>
                        {p.status === 'PAID' ? `Pagada${paidOn(p.paidAt)}` : 'Pendiente'}
                      </Badge>
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        )}
      </Card>
    </section>
  );
}
