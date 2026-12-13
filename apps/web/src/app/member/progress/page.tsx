'use client';

import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { ProgressChart } from '@/components/member/ProgressChart';
import { Alert, Button, Card, cn, Input, Modal, Tabs } from '@/components/ui';
import { api, describeApiError } from '@/lib/api';
import { formatDecimal, localDateKey, parseDateKey } from '@/lib/home';
import {
  bmiLabel,
  bodyOf,
  byDate,
  chartPoints,
  formErrors,
  summarize,
  type Measurement,
  type MeasurementForm,
  type Metric,
} from '@/lib/progress';
import { userErrorMessage } from '@/lib/users';

const slashed = (key: string) => key.split('-').reverse().join('/');
const monthName = (key: string) => parseDateKey(key).toLocaleDateString('es-AR', { month: 'long' });
const decimalText = (value: number | null) =>
  value === null ? '' : String(value).replace('.', ',');

function Kpi({ label, value, hint }: { label: string; value: string; hint: ReactNode }) {
  return (
    <Card padding="lg" className="flex flex-col gap-2.5">
      <dt className="text-xs text-text-muted">{label}</dt>
      <dd className="font-mono text-2xl leading-tight tracking-[-0.02em] text-text lg:text-4xl">
        {value}
      </dd>
      <dd className="text-xs text-text-muted">{hint}</dd>
    </Card>
  );
}

function MeasurementFormCard({
  editing,
  lastHeight,
  onSaved,
  onCancel,
}: {
  editing: Measurement | null;
  /** La altura casi no cambia: se propone la última. */
  lastHeight: number | null;
  onSaved: (message: string) => void;
  onCancel: () => void;
}) {
  const [today] = useState(() => localDateKey(new Date()));
  const [form, setForm] = useState<MeasurementForm>(() => ({
    date: editing?.date ?? today,
    weight: decimalText(editing?.weightKg ?? null),
    height: decimalText(editing ? editing.heightCm : lastHeight),
    notes: editing?.notes ?? '',
  }));
  const [errors, setErrors] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  const set = (field: keyof MeasurementForm) => (e: { target: { value: string } }) =>
    setForm((f) => ({ ...f, [field]: e.target.value }));

  async function submit(event: FormEvent) {
    event.preventDefault();
    const problems = formErrors(form, today);
    setErrors(problems);
    if (problems.length > 0) return;

    setSaving(true);
    try {
      await api(editing ? `/me/progress/${editing.id}` : '/me/progress', {
        method: editing ? 'PUT' : 'POST',
        json: bodyOf(form),
      });
      // Queda listo para cargar otro control.
      if (!editing) setForm((f) => ({ ...f, weight: '', notes: '' }));
      onSaved(editing ? 'Control actualizado.' : 'Control guardado.');
    } catch (err) {
      setErrors([userErrorMessage(err, 'No se pudo guardar el control.')]);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card padding="lg">
      <form onSubmit={(e) => void submit(e)} noValidate className="flex flex-col gap-3.5">
        <div>
          <h2 className="font-display text-2xl font-medium text-text">
            {editing ? 'Editar medición' : 'Nueva medición'}
          </h2>
          <p className="mt-1 text-xs text-text-muted">
            {editing
              ? `Control del ${slashed(editing.date)}.`
              : 'Guardá tu control semanal o quincenal.'}
          </p>
        </div>
        <Input
          label="Fecha del control"
          type="date"
          mono
          max={today}
          value={form.date}
          onChange={set('date')}
        />
        <div className="grid grid-cols-2 gap-3.5">
          <Input
            label="Peso corporal (kg)"
            inputMode="decimal"
            mono
            value={form.weight}
            onChange={set('weight')}
          />
          <Input
            label="Altura (cm)"
            inputMode="decimal"
            mono
            value={form.height}
            onChange={set('height')}
          />
        </div>
        <Input
          label="Observaciones / sensaciones"
          maxLength={500}
          value={form.notes}
          onChange={set('notes')}
        />
        {errors.length > 0 && (
          <Alert variant="danger">
            <ul>
              {errors.map((e) => (
                <li key={e}>{e}</li>
              ))}
            </ul>
          </Alert>
        )}
        <Button type="submit" size="lg" fullWidth loading={saving}>
          {editing ? 'Guardar cambios' : '+ Guardar registro'}
        </Button>
        {editing && (
          <Button variant="ghost" fullWidth onClick={onCancel}>
            Cancelar edición
          </Button>
        )}
      </form>
    </Card>
  );
}

/** Mi evolución y progreso (Figma 07). */
export default function MemberProgressPage() {
  const [entries, setEntries] = useState<Measurement[] | null>(null);
  const [version, setVersion] = useState(0);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [metric, setMetric] = useState<Metric>('weight');
  const [editing, setEditing] = useState<Measurement | null>(null);
  const [deleting, setDeleting] = useState<Measurement | null>(null);
  const formRef = useRef<HTMLDivElement>(null);
  const closeDelete = useCallback(() => setDeleting(null), []);

  useEffect(() => {
    let stale = false;
    api<Measurement[]>('/me/progress')
      .then((list) => {
        if (!stale) setEntries(list);
      })
      .catch((err: unknown) => {
        if (!stale) setLoadError(describeApiError(err, 'No se pudo cargar tu progreso.'));
      });
    return () => {
      stale = true;
    };
  }, [version]);

  function changed(message: string) {
    setNotice(message);
    setActionError(null);
    setEditing(null);
    setVersion((v) => v + 1);
  }

  function edit(entry: Measurement) {
    setEditing(entry);
    setNotice(null);
    // En móvil el formulario queda arriba: se lleva la vista hasta él.
    formRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' });
  }

  async function remove(entry: Measurement) {
    setDeleting(null);
    setActionError(null);
    try {
      await api(`/me/progress/${entry.id}`, { method: 'DELETE' });
      changed('Control eliminado.');
    } catch (err) {
      setActionError(describeApiError(err, 'No se pudo eliminar el control.'));
    }
  }

  const summary = summarize(entries ?? []);
  const points = chartPoints(entries ?? [], metric);
  const history = byDate(entries ?? []).reverse();

  return (
    <section className="flex min-h-dvh w-full flex-col gap-6 px-4 py-6 md:px-8 lg:px-10 lg:py-9">
      <header className="pr-12 md:pr-32">
        <h1 className="font-display text-[28px] leading-tight font-medium tracking-[-0.02em] text-text lg:text-4xl">
          Mi evolución y progreso
        </h1>
        <p className="mt-1.5 text-sm text-text-muted">
          Seguí tus mediciones y descubrí cómo evoluciona tu entrenamiento.
        </p>
      </header>

      {notice && <Alert variant="success">{notice}</Alert>}
      {actionError && <Alert variant="danger">{actionError}</Alert>}

      {loadError ? (
        <Alert variant="danger">{loadError}</Alert>
      ) : !entries ? (
        <p className="py-16 text-center text-sm text-text-muted">Cargando tu progreso…</p>
      ) : (
        <>
          <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-5">
            <Kpi
              label="Peso actual"
              value={summary.weight === null ? '—' : `${formatDecimal(summary.weight)} kg`}
              hint={
                summary.weightChange === null
                  ? 'Sin cambios para comparar'
                  : `${summary.weightChange > 0 ? '+' : summary.weightChange < 0 ? '−' : ''}${formatDecimal(Math.abs(summary.weightChange))} kg desde ${monthName(summary.since!)}`
              }
            />
            <Kpi
              label="Altura registrada"
              value={summary.height === null ? '—' : `${summary.height} cm`}
              hint={
                summary.heightDate
                  ? `Última actualización: ${monthName(summary.heightDate)}`
                  : 'Sin datos todavía'
              }
            />
            <Kpi
              label="IMC estimado"
              value={summary.bmi === null ? '—' : formatDecimal(summary.bmi)}
              hint={summary.bmi === null ? 'Necesita peso y altura' : bmiLabel(summary.bmi)}
            />
            <Kpi
              label="Edad / Mediciones"
              value={summary.age === null ? '—' : `${summary.age} años`}
              hint={`${summary.count} ${summary.count === 1 ? 'control guardado' : 'controles guardados'}${
                summary.age === null ? ' · cargá tu fecha de nacimiento en Mi cuenta' : ''
              }`}
            />
          </dl>

          <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
            <Card padding="lg" className="order-2 flex min-w-0 flex-col gap-4 xl:order-1">
              {history.length === 0 ? (
                <div className="py-12 text-center">
                  <p className="font-display text-xl font-medium text-text">
                    Todavía no cargaste mediciones
                  </p>
                  <p className="mt-1.5 text-sm text-text-muted">
                    Registrá tu primer control para empezar a ver tu evolución.
                  </p>
                </div>
              ) : (
                <>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h2 className="font-display text-2xl font-medium text-text">
                        Tu progreso, en perspectiva
                      </h2>
                      <p className="mt-1 text-xs text-text-muted">
                        {metric === 'weight' ? 'Peso corporal' : 'Índice de masa corporal'} · todos
                        tus controles
                      </p>
                    </div>
                    <Tabs
                      ariaLabel="Medida del gráfico"
                      items={[
                        { id: 'weight', label: 'Peso (kg)' },
                        { id: 'bmi', label: 'IMC' },
                      ]}
                      value={metric}
                      onChange={setMetric}
                    />
                  </div>

                  {points.length === 0 ? (
                    <p className="py-10 text-center text-sm text-text-muted">
                      No hay datos para esta medida.
                    </p>
                  ) : (
                    <ProgressChart points={points} metric={metric} />
                  )}

                  <h3 className="font-display text-lg font-medium text-text">
                    Historial de controles
                  </h3>
                  <table className="w-full text-left text-xs">
                    <thead className="text-[11px] tracking-[0.06em] text-text-muted uppercase">
                      <tr className="border-b border-border">
                        <th className="py-3 pr-3 font-normal">Fecha</th>
                        <th className="py-3 pr-3 font-normal">Peso</th>
                        <th className="hidden py-3 pr-3 font-normal sm:table-cell">Altura</th>
                        <th className="hidden py-3 pr-3 font-normal md:table-cell">Notas</th>
                        <th className="py-3 font-normal">Acción</th>
                      </tr>
                    </thead>
                    <tbody className="text-text">
                      {history.map((e) => (
                        <tr
                          key={e.id}
                          className={cn(
                            'border-b border-border',
                            editing?.id === e.id && 'bg-accent-soft',
                          )}
                        >
                          <td className="py-4 pr-3 font-mono">{slashed(e.date)}</td>
                          <td className="py-4 pr-3 font-mono">
                            {e.weightKg === null ? '—' : `${formatDecimal(e.weightKg)} kg`}
                          </td>
                          <td className="hidden py-4 pr-3 font-mono sm:table-cell">
                            {e.heightCm === null ? '—' : `${e.heightCm} cm`}
                          </td>
                          <td className="hidden py-4 pr-3 md:table-cell">{e.notes ?? '—'}</td>
                          <td className="py-4">
                            <span className="flex gap-4">
                              <button
                                type="button"
                                onClick={() => edit(e)}
                                aria-label={`Editar control del ${slashed(e.date)}`}
                                className="cursor-pointer hover:text-accent-text focus-visible:outline-2 focus-visible:outline-accent"
                              >
                                Editar
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeleting(e)}
                                aria-label={`Eliminar control del ${slashed(e.date)}`}
                                className="cursor-pointer hover:text-danger-text focus-visible:outline-2 focus-visible:outline-accent"
                              >
                                Eliminar
                              </button>
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </>
              )}
            </Card>

            <div ref={formRef} className="order-1 xl:order-2">
              <MeasurementFormCard
                key={editing?.id ?? 'new'}
                editing={editing}
                lastHeight={summary.height}
                onSaved={changed}
                onCancel={() => setEditing(null)}
              />
            </div>
          </div>
        </>
      )}

      <Modal
        open={deleting !== null}
        onClose={closeDelete}
        title="Eliminar control"
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={closeDelete}>
              Cancelar
            </Button>
            <Button variant="danger" onClick={() => deleting && void remove(deleting)}>
              Eliminar
            </Button>
          </>
        }
      >
        <p className="text-text-secondary">
          Se borra el control del {deleting && slashed(deleting.date)}. No se puede deshacer.
        </p>
      </Modal>
    </section>
  );
}
