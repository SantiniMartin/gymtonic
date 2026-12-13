'use client';

import { useCallback, useEffect, useState } from 'react';
import { ShiftsDrawer } from '@/components/admin/ShiftsDrawer';
import { Alert, Badge, Button, Card, Modal, Select } from '@/components/ui';
import { api } from '@/lib/api';
import { money } from '@/lib/front-desk';
import { payrollTotals, type AdminPayroll, type GenerateResult } from '@/lib/payroll';
import { hoursText, periodName, recentPeriods } from '@/lib/shifts';
import { userErrorMessage } from '@/lib/users';

type Result = { period: string } & ({ items: AdminPayroll[] } | { error: string });

const fullName = (p: AdminPayroll) => `${p.trainer.firstName} ${p.trainer.lastName}`;

const paidLabel = (iso: string | null) => {
  if (!iso) return 'Pagada';
  const d = new Date(iso);
  return `Pagada (${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')})`;
};

const counted = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

function Kpi({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <Card padding="lg" className="flex flex-col gap-4">
      <dt className="text-[13px] text-text-muted">{label}</dt>
      <dd className="font-mono text-[28px] leading-tight text-text">{value}</dd>
      <dd className="font-mono text-xs text-text-muted">{hint}</dd>
    </Card>
  );
}

/** Nómina y pago a entrenadores (Figma 17 y 28). */
export default function AdminPayrollPage() {
  const [periods] = useState(() => recentPeriods(new Date()));
  const [period, setPeriod] = useState(periods[0]!);
  const [result, setResult] = useState<Result | null>(null);
  const [version, setVersion] = useState(0);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [reviewing, setReviewing] = useState<string | null>(null);
  const [paying, setPaying] = useState<AdminPayroll | null>(null);

  useEffect(() => {
    let stale = false;
    api<AdminPayroll[]>(`/admin/payroll?period=${period}`)
      .then((items) => {
        if (!stale) setResult({ period, items });
      })
      .catch((err: unknown) => {
        if (!stale) {
          setResult({ period, error: userErrorMessage(err, 'No se pudo cargar la nómina.') });
        }
      });
    return () => {
      stale = true;
    };
  }, [period, version]);

  const closeDrawer = useCallback(() => setReviewing(null), []);
  const closeConfirm = useCallback(() => setPaying(null), []);

  async function generate(afterCorrection = false) {
    setBusy(true);
    setNotice(null);
    setActionError(null);
    try {
      const r = await api<GenerateResult>('/admin/payroll/generate', {
        method: 'POST',
        json: { period },
      });
      const skipped = r.skippedPaidCount
        ? ` ${counted(r.skippedPaidCount, 'pagada no cambió', 'pagadas no cambiaron')}.`
        : '';
      setNotice(
        `${afterCorrection ? 'Turno corregido. ' : ''}Nómina calculada: ${counted(r.generatedCount, 'nueva', 'nuevas')}, ${counted(r.updatedCount, 'actualizada', 'actualizadas')}.${skipped}`,
      );
    } catch (err) {
      const reason = userErrorMessage(err, 'No se pudo calcular la nómina.');
      setActionError(
        afterCorrection ? `El turno se guardó, pero falta recalcular la nómina: ${reason}` : reason,
      );
    } finally {
      setBusy(false);
      setVersion((v) => v + 1);
    }
  }

  async function pay(item: AdminPayroll) {
    setBusy(true);
    setNotice(null);
    setActionError(null);
    try {
      await api<AdminPayroll>(`/admin/payroll/${item.id}/pay`, { method: 'POST' });
      setNotice(`Nómina de ${fullName(item)} marcada como pagada.`);
    } catch (err) {
      setActionError(userErrorMessage(err, 'No se pudo registrar el pago.'));
    } finally {
      setBusy(false);
      setPaying(null);
      setVersion((v) => v + 1);
    }
  }

  const loaded = result?.period === period ? result : null;
  const items = loaded && 'items' in loaded ? loaded.items : null;
  const totals = items ? payrollTotals(items) : null;
  const month = periodName(period).split(' ')[0]!.toLowerCase();
  const reviewed = items?.find((p) => p.id === reviewing) ?? null;

  return (
    <section className="flex min-h-dvh w-full flex-col gap-6 px-4 py-6 md:px-8 lg:px-10 lg:py-9">
      <header className="flex flex-wrap items-center justify-between gap-4 pr-12 md:pr-32">
        <div>
          <h1 className="font-display text-[28px] leading-tight font-medium tracking-[-0.02em] text-text lg:text-4xl">
            Nómina y pago a entrenadores
          </h1>
          <p className="mt-1.5 text-sm text-text-muted">
            (Horas fichadas × valor hora) + (alumnos activos × bono por alumno).
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="w-52">
            <Select
              aria-label="Período"
              mono
              value={period}
              onChange={(e) => {
                setPeriod(e.target.value);
                setNotice(null);
                setActionError(null);
              }}
              options={periods.map((p) => ({ value: p, label: periodName(p) }))}
            />
          </div>
          <Button loading={busy && !paying} onClick={() => void generate()}>
            Generar / Recalcular nómina
          </Button>
        </div>
      </header>

      {notice && <Alert variant="success">{notice}</Alert>}
      {actionError && <Alert variant="danger">{actionError}</Alert>}

      <dl className="grid gap-4 md:grid-cols-3 md:gap-5">
        <Kpi
          label="Total nómina del mes"
          value={totals ? money(totals.total) : '—'}
          hint={items ? counted(items.length, 'entrenador', 'entrenadores') : ''}
        />
        <Kpi
          label="Pendiente de acreditar"
          value={totals ? money(totals.pending) : '—'}
          hint={
            totals
              ? counted(totals.pendingCount, 'liquidación abierta', 'liquidaciones abiertas')
              : ''
          }
        />
        <Kpi
          label="Ya abonado"
          value={totals ? money(totals.paid) : '—'}
          hint={
            totals ? counted(totals.paidCount, 'entrenador pagado', 'entrenadores pagados') : ''
          }
        />
      </dl>

      <Card padding="lg" className="flex flex-col gap-4">
        <div>
          <h2 className="font-display text-xl font-medium text-text">Liquidaciones de {month}</h2>
          <p className="mt-1 text-[13px] text-text-muted">
            Horas fichadas y alumnos activos · Importes expresados en ARS.
          </p>
        </div>
        {loaded && 'error' in loaded ? (
          <Alert variant="danger">{loaded.error}</Alert>
        ) : !items ? (
          <p className="py-8 text-center text-sm text-text-muted">Cargando nómina…</p>
        ) : items.length === 0 ? (
          <p className="py-8 text-center text-sm text-text-muted">
            Todavía no se generó la nómina de este período.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[13px]">
              <thead className="text-[11px] text-text-muted uppercase">
                <tr className="border-b border-border">
                  <th className="py-3 pr-3 font-normal">Entrenador</th>
                  <th className="hidden py-3 pr-3 font-normal md:table-cell">Horas</th>
                  <th className="hidden py-3 pr-3 font-normal md:table-cell">Alumnos</th>
                  <th className="hidden py-3 pr-3 font-normal xl:table-cell">Subtotal horas</th>
                  <th className="hidden py-3 pr-3 font-normal xl:table-cell">Subtotal alumnos</th>
                  <th className="py-3 pr-3 font-normal">Total a pagar</th>
                  <th className="hidden py-3 pr-3 font-normal sm:table-cell">Estado</th>
                  <th className="py-3 font-normal">Acciones</th>
                </tr>
              </thead>
              <tbody className="font-mono text-text">
                {items.map((p) => (
                  <tr key={p.id} className="border-b border-border">
                    <td className="py-4 pr-3 font-sans">
                      <span className="block text-sm font-medium">{fullName(p)}</span>
                      <span className="hidden text-xs text-text-muted lg:block">
                        {p.trainer.email}
                      </span>
                    </td>
                    <td className="hidden py-4 pr-3 md:table-cell">{hoursText(p.hoursWorked)}</td>
                    <td className="hidden py-4 pr-3 md:table-cell">{p.studentsCount}</td>
                    <td className="hidden py-4 pr-3 xl:table-cell">{money(p.hoursAmount)}</td>
                    <td className="hidden py-4 pr-3 xl:table-cell">{money(p.studentsAmount)}</td>
                    <td className="py-4 pr-3">{money(p.total)}</td>
                    <td className="hidden py-4 pr-3 font-sans sm:table-cell">
                      <Badge size="sm" variant={p.status === 'PAID' ? 'accent' : 'warning'}>
                        {p.status === 'PAID' ? paidLabel(p.paidAt) : 'Pendiente'}
                      </Badge>
                    </td>
                    <td className="py-4 font-sans">
                      <div className="flex flex-wrap gap-2">
                        <Button size="sm" variant="secondary" onClick={() => setReviewing(p.id)}>
                          Revisar turnos
                        </Button>
                        {p.status === 'PENDING' && (
                          <Button size="sm" variant="outline" onClick={() => setPaying(p)}>
                            Marcar pagada
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {reviewed && (
        <ShiftsDrawer payroll={reviewed} onClose={closeDrawer} onCorrected={() => generate(true)} />
      )}

      {paying && (
        <Modal
          open
          onClose={closeConfirm}
          title="Marcar nómina como pagada"
          subtitle="Se le avisa al entrenador. No se puede deshacer ni recalcular después."
        >
          <p className="text-sm text-text">
            {fullName(paying)} · {periodName(paying.period)} ·{' '}
            <span className="font-mono">{money(paying.total)}</span>
          </p>
          <div className="mt-5 flex justify-end gap-2.5">
            <Button variant="outline" onClick={closeConfirm} disabled={busy}>
              Cancelar
            </Button>
            <Button loading={busy} onClick={() => void pay(paying)}>
              Confirmar pago
            </Button>
          </div>
        </Modal>
      )}
    </section>
  );
}
