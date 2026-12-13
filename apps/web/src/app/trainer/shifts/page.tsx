'use client';

import { useEffect, useState } from 'react';
import { Alert, Badge, Button, Card } from '@/components/ui';
import { api, describeApiError } from '@/lib/api';
import { money } from '@/lib/front-desk';
import {
  clock,
  dayLabel,
  fetchShifts,
  hoursText,
  monthStats,
  notifyShiftChanged,
  secondsSince,
  span,
  timeOfDay,
  useNow,
  type Salary,
  type Shift,
} from '@/lib/shifts';

const RECENT = 12;

function Kpi({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <Card padding="lg" className="flex flex-col gap-4">
      <dt className="text-[13px] text-text-muted">{label}</dt>
      <dd className="font-mono text-[28px] leading-tight text-text">{value}</dd>
      <dd className="font-mono text-xs text-text-muted">{hint}</dd>
    </Card>
  );
}

/** Registro de ingreso y egreso del entrenador (Figma 12). */
export default function TrainerShiftsPage() {
  const [loaded, setLoaded] = useState<{ shifts: Shift[]; at: number } | null>(null);
  const shifts = loaded?.shifts ?? null;
  const now = useNow(1000, loaded?.at);
  const [salary, setSalary] = useState<Salary | null>(null);
  const [version, setVersion] = useState(0);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let stale = false;
    fetchShifts()
      .then((list) => {
        if (!stale) setLoaded({ shifts: list, at: Date.now() });
      })
      .catch((err: unknown) => {
        if (!stale) setLoadError(describeApiError(err, 'No se pudieron cargar tus turnos.'));
      });
    // La tarifa es informativa: sin ella el fichaje funciona igual.
    api<Salary>('/trainer/salary')
      .then((data) => {
        if (!stale) setSalary(data);
      })
      .catch(() => {});
    return () => {
      stale = true;
    };
  }, [version]);

  async function register(kind: 'check-in' | 'check-out') {
    setBusy(true);
    setActionError(null);
    setNotice(null);
    try {
      const shift = await api<Shift>(`/trainer/shifts/${kind}`, { method: 'POST' });
      setNotice(
        kind === 'check-in'
          ? `Ingreso registrado a las ${timeOfDay(shift.checkIn)} hs.`
          : `Egreso registrado: ${span(shift.durationMinutes ?? 0)} trabajados.`,
      );
    } catch (err) {
      setActionError(describeApiError(err, 'No se pudo registrar el fichaje.'));
    } finally {
      setBusy(false);
      // Aunque falle (por ejemplo, ya había un turno abierto) se vuelve a leer el estado real.
      setVersion((v) => v + 1);
      notifyShiftChanged();
    }
  }

  const today = new Date(now);
  const sorted = [...(shifts ?? [])].sort((a, b) => b.checkIn.localeCompare(a.checkIn));
  const open = sorted.find((s) => s.open) ?? null;
  const stats = monthStats(sorted, today);
  const month = today.toLocaleDateString('es-AR', { month: 'long' });
  const elapsed = open ? secondsSince(open.checkIn, now) : 0;

  return (
    <section className="flex min-h-dvh w-full flex-col gap-6 px-4 py-6 md:px-8 lg:px-10 lg:py-9">
      <header className="pr-12 md:pr-32">
        <h1 className="font-display text-[28px] leading-tight font-medium tracking-[-0.02em] text-text lg:text-4xl">
          Registro de ingreso y egreso
        </h1>
        <p className="mt-1.5 text-sm text-text-muted">
          Tus horas fichadas impactan automáticamente en el cálculo de tu liquidación mensual.
        </p>
      </header>

      {notice && <Alert variant="success">{notice}</Alert>}
      {actionError && <Alert variant="danger">{actionError}</Alert>}

      {loadError ? (
        <Alert variant="danger">{loadError}</Alert>
      ) : !shifts ? (
        <p className="py-16 text-center text-sm text-text-muted">Cargando tus turnos…</p>
      ) : (
        <div className="grid items-start gap-6 xl:grid-cols-[380px_minmax(0,1fr)]">
          <Card padding="lg" className="flex flex-col gap-6">
            {open ? (
              <>
                <p className="font-mono text-[11px] text-accent-text">● TURNO EN CURSO EN SALA</p>
                <p
                  role="timer"
                  aria-label="Tiempo trabajado"
                  className="font-mono text-5xl font-medium text-text"
                >
                  {clock(elapsed)}
                </p>
                <div className="flex flex-col gap-2">
                  <p className="font-mono text-[11px] text-text-muted">CHECK-IN REGISTRADO</p>
                  <p className="font-display text-[17px] font-medium text-text">
                    {dayLabel(open.checkIn, today)}
                  </p>
                  <p className="font-mono text-[22px] text-text">{timeOfDay(open.checkIn)} hs</p>
                </div>
                <Button
                  size="lg"
                  fullWidth
                  loading={busy}
                  onClick={() => void register('check-out')}
                >
                  Registrar egreso (Check-out)
                </Button>
              </>
            ) : (
              <>
                <p className="font-mono text-[11px] text-text-muted">● SIN TURNO ABIERTO</p>
                <p className="font-mono text-5xl font-medium text-text-muted">00:00:00</p>
                <p className="text-sm text-text-muted">
                  Registrá tu ingreso cuando empieces a trabajar en sala.
                </p>
                <Button
                  size="lg"
                  fullWidth
                  loading={busy}
                  onClick={() => void register('check-in')}
                >
                  Registrar ingreso (Check-in)
                </Button>
              </>
            )}
            <div className="rounded-[10px] border border-border bg-surface-inset p-4 text-text-muted">
              <p className="font-mono text-[10px]">UN TURNO ABIERTO A LA VEZ</p>
              <p className="mt-2 text-[13px]">
                Al cerrar se guardan los minutos trabajados. Si olvidaste un egreso, pedile a
                Administración que lo corrija.
              </p>
            </div>
          </Card>

          <div className="flex min-w-0 flex-col gap-6">
            <dl className="grid gap-4 sm:grid-cols-3">
              <Kpi
                label={`Horas ${month}`}
                value={hoursText(stats.hours)}
                hint="Turnos ya cerrados"
              />
              <Kpi
                label="Turnos cerrados"
                value={String(stats.closed)}
                hint={
                  stats.averageHours === null
                    ? 'Sin turnos este mes'
                    : `Prom. ${hoursText(stats.averageHours)} / turno`
                }
              />
              <Kpi
                label="Valor hora"
                value={salary ? money(salary.hourlyRate) : '—'}
                hint="Tarifa vigente"
              />
            </dl>

            <Card padding="lg" className="flex flex-col gap-4">
              <div>
                <h2 className="font-display text-[22px] font-medium text-text">
                  Historial reciente de turnos
                </h2>
                <p className="mt-1 text-[13px] text-text-muted">
                  Registro de check-in, check-out y duración exacta.
                </p>
              </div>
              {sorted.length === 0 ? (
                <p className="py-8 text-center text-sm text-text-muted">
                  Todavía no registraste turnos.
                </p>
              ) : (
                <table className="w-full text-left text-[13px]">
                  <thead className="text-[11px] text-text-muted uppercase">
                    <tr className="border-b border-border">
                      <th className="py-3 pr-3 font-normal">Fecha</th>
                      <th className="py-3 pr-3 font-normal">Check-in</th>
                      <th className="py-3 pr-3 font-normal">Check-out</th>
                      <th className="py-3 pr-3 font-normal">Duración</th>
                      <th className="hidden py-3 font-normal sm:table-cell">Estado</th>
                    </tr>
                  </thead>
                  <tbody className="font-mono text-text">
                    {sorted.slice(0, RECENT).map((s) => (
                      <tr key={s.id} className="border-b border-border">
                        <td className="py-4 pr-3">{dayLabel(s.checkIn, today)}</td>
                        <td className="py-4 pr-3">{timeOfDay(s.checkIn)}</td>
                        <td className="py-4 pr-3">{s.checkOut ? timeOfDay(s.checkOut) : '—'}</td>
                        <td className="py-4 pr-3">
                          {s.open
                            ? `En curso (${span(Math.floor(secondsSince(s.checkIn, now) / 60))})`
                            : span(s.durationMinutes ?? 0)}
                        </td>
                        <td className="hidden py-4 font-sans sm:table-cell">
                          <Badge size="sm" variant={s.open ? 'accent' : 'neutral'}>
                            {s.open ? 'Abierto' : 'Cerrado'}
                          </Badge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </Card>
          </div>
        </div>
      )}
    </section>
  );
}
