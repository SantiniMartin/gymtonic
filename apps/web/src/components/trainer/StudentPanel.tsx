'use client';

import { useEffect, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { Download } from 'lucide-react';
import { WeightChart } from '@/components/trainer/WeightChart';
import { Alert, Badge, Button, Tabs } from '@/components/ui';
import { api, apiBlob, describeApiError } from '@/lib/api';
import { saveBlob } from '@/lib/download';
import { formatDecimal, localDateKey } from '@/lib/home';
import type { Routine } from '@/lib/routines';
import {
  ageOn,
  bodySummary,
  complianceLabel,
  lastCheckLabel,
  monthYear,
  scheduleDayList,
  scheduleRanges,
  type StudentDetail,
} from '@/lib/trainer';

const LINK =
  'inline-flex h-10 items-center rounded-[8px] px-4 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-accent';
const LINK_PRIMARY = `${LINK} bg-accent text-accent-fg hover:bg-accent-hover`;
const LINK_SECONDARY = `${LINK} border border-border bg-surface-muted text-text hover:border-border-strong`;

type Loaded = { id: string } & (
  | { student: StudentDetail; routine: Routine | null; routineError: string | null }
  | { error: string }
);

function Kpi({ label, value, hint }: { label: string; value: ReactNode; hint?: ReactNode }) {
  return (
    <div className="flex flex-col gap-2 rounded-[10px] border border-border bg-surface-inset px-4 py-4">
      <dt className="text-xs tracking-[0.06em] text-text-muted">{label}</dt>
      <dd className="font-mono text-base text-text">{value}</dd>
      {hint && <dd className="font-mono text-[11px] text-text-muted">{hint}</dd>}
    </div>
  );
}

/** Ficha del alumno seleccionado: indicadores, rutina activa y evolución (Figma 10). */
export function StudentPanel({ studentId }: { studentId: string }) {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [tab, setTab] = useState<'routine' | 'evolution'>('routine');
  const [downloading, setDownloading] = useState(false);
  const [pdfError, setPdfError] = useState<string | null>(null);
  const [now] = useState(() => new Date());

  useEffect(() => {
    let stale = false;
    async function load() {
      const student = await api<StudentDetail>(`/trainer/students/${studentId}`);
      let routine: Routine | null = null;
      let routineError: string | null = null;
      if (student.activeRoutine) {
        try {
          routine = await api<Routine>(`/trainer/routines/${student.activeRoutine.id}`);
        } catch (err) {
          // Puede haberla armado otro entrenador: se muestra la ficha igual.
          routineError = describeApiError(err, 'No se pudo cargar la rutina.');
        }
      }
      if (!stale) setLoaded({ id: studentId, student, routine, routineError });
    }
    load().catch((err: unknown) => {
      if (!stale) {
        setLoaded({ id: studentId, error: describeApiError(err, 'No se pudo cargar la ficha.') });
      }
    });
    return () => {
      stale = true;
    };
  }, [studentId]);

  if (loaded?.id !== studentId) {
    return <p className="py-12 text-center text-sm text-text-muted">Cargando la ficha…</p>;
  }
  if ('error' in loaded) return <Alert variant="danger">{loaded.error}</Alert>;

  const { student, routine, routineError } = loaded;
  const today = localDateKey(now);
  const body = bodySummary(student.progress);
  const builder = `/trainer/routines/new?member=${student.id}`;

  async function downloadPdf() {
    if (!student.activeRoutine) return;
    setDownloading(true);
    setPdfError(null);
    try {
      const { blob, filename } = await apiBlob(`/trainer/routines/${student.activeRoutine.id}/pdf`);
      saveBlob(blob, filename ?? `rutina-${student.fullName}.pdf`);
    } catch (err) {
      setPdfError(describeApiError(err, 'No se pudo descargar el PDF.'));
    } finally {
      setDownloading(false);
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h2 className="font-display text-3xl leading-tight font-medium tracking-[-0.02em] text-text">
            {student.fullName}
          </h2>
          <p className="mt-1 text-[13px] break-all text-text-muted">
            {student.email}
            {student.birthDate && ` · ${ageOn(student.birthDate, now)} años`}
          </p>
          <p className="text-xs text-text-muted">
            Socio desde {monthYear(student.membershipStartDate)}
          </p>
          {student.feeStatus === 'IN_DEBT' && (
            <Badge variant="warning" size="sm" className="mt-2">
              Adeuda {student.overdueInvoices} {student.overdueInvoices === 1 ? 'cuota' : 'cuotas'}
            </Badge>
          )}
        </div>
        <div className="flex flex-wrap gap-2.5">
          {student.activeRoutine ? (
            <>
              <Link
                href={`/trainer/routines/${student.activeRoutine.id}`}
                className={LINK_SECONDARY}
              >
                Editar rutina
              </Link>
              <Button
                variant="secondary"
                onClick={() => void downloadPdf()}
                loading={downloading}
                leftIcon={<Download aria-hidden="true" className="size-4" />}
              >
                Descargar PDF
              </Button>
            </>
          ) : (
            <Link href={builder} className={LINK_PRIMARY}>
              + Crear rutina para {student.fullName.split(' ')[0]}
            </Link>
          )}
        </div>
      </div>

      {pdfError && <Alert variant="danger">{pdfError}</Alert>}

      <dl className="grid gap-3 sm:grid-cols-3">
        <Kpi label="Peso / Altura" value={body.text} hint={body.change} />
        <Kpi
          label="Adherencia · 30 días"
          value={`${student.adherence.sessions30d} ${student.adherence.sessions30d === 1 ? 'sesión' : 'sesiones'}`}
          hint={`Último check: ${lastCheckLabel(student.adherence.lastCheckAt, now)}`}
        />
        <Kpi
          label="Horarios declarados"
          value={scheduleDayList(student.schedules)}
          hint={scheduleRanges(student.schedules) || 'Sin horarios cargados'}
        />
      </dl>

      <Tabs
        variant="underline"
        ariaLabel="Seguimiento del alumno"
        items={[
          { id: 'routine', label: 'Rutina activa' },
          { id: 'evolution', label: 'Evolución física' },
        ]}
        value={tab}
        onChange={setTab}
      />

      {tab === 'routine' ? (
        routineError ? (
          <Alert variant="warning">{routineError}</Alert>
        ) : !routine ? (
          <p className="text-sm text-text-muted">Todavía no tiene una rutina activa.</p>
        ) : (
          <div className="flex flex-col gap-3">
            <h3 className="font-display text-2xl font-medium text-text">{routine.name}</h3>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="text-[11px] tracking-[0.06em] text-text-muted uppercase">
                  <tr className="border-b border-border">
                    <th className="py-3 pr-4 font-normal">Día</th>
                    <th className="py-3 pr-4 font-normal">Enfoque</th>
                    <th className="py-3 pr-4 font-normal">Ejercicios</th>
                    <th className="hidden py-3 font-normal sm:table-cell">Último cumplimiento</th>
                  </tr>
                </thead>
                <tbody className="text-text">
                  {[...routine.days]
                    .sort((a, b) => a.order - b.order)
                    .map((day, i) => {
                      const compliance = complianceLabel(
                        student.adherence.days.find((d) => d.dayId === day.id),
                        day.exercises.length,
                        today,
                      );
                      return (
                        <tr key={day.id} className="border-b border-border">
                          <td className="py-4 pr-4 font-mono whitespace-nowrap">Día {i + 1}</td>
                          <td className="py-4 pr-4">
                            {day.title}
                            <span className="mt-1 block font-mono text-[11px] text-text-muted sm:hidden">
                              {compliance}
                            </span>
                          </td>
                          <td className="py-4 pr-4 font-mono">{day.exercises.length}</td>
                          <td className="hidden py-4 font-mono sm:table-cell">{compliance}</td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            </div>
          </div>
        )
      ) : (
        <div className="flex flex-col gap-4">
          <WeightChart
            points={student.progress.flatMap((p) =>
              p.weightKg === null ? [] : [{ date: p.date, value: p.weightKg }],
            )}
          />
          {student.progress.length === 0 ? (
            <p className="text-sm text-text-muted">Todavía no cargó controles.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="text-[11px] tracking-[0.06em] text-text-muted uppercase">
                  <tr className="border-b border-border">
                    <th className="py-3 pr-4 font-normal">Fecha</th>
                    <th className="py-3 pr-4 font-normal">Peso</th>
                    <th className="hidden py-3 pr-4 font-normal sm:table-cell">Altura</th>
                    <th className="py-3 pr-4 font-normal">IMC</th>
                    <th className="hidden py-3 font-normal sm:table-cell">Notas</th>
                  </tr>
                </thead>
                <tbody className="text-text">
                  {[...student.progress].reverse().map((p) => (
                    <tr key={p.id} className="border-b border-border">
                      <td className="py-3 pr-4 font-mono">
                        {p.date.split('-').reverse().join('/')}
                      </td>
                      <td className="py-3 pr-4 font-mono">
                        {p.weightKg === null ? '—' : `${formatDecimal(p.weightKg)} kg`}
                      </td>
                      <td className="hidden py-3 pr-4 font-mono sm:table-cell">
                        {p.heightCm === null ? '—' : `${p.heightCm} cm`}
                      </td>
                      <td className="py-3 pr-4 font-mono">
                        {p.bmi === null ? '—' : formatDecimal(p.bmi)}
                      </td>
                      <td className="hidden py-3 text-text-muted sm:table-cell">
                        {p.notes ?? '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
