'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowDown, ArrowUp, Download } from 'lucide-react';
import { CatalogPicker } from '@/components/trainer/CatalogPicker';
import { Alert, Button, Card, cn, Drawer, Input, Modal, Select } from '@/components/ui';
import { api, apiBlob, describeApiError } from '@/lib/api';
import { saveBlob } from '@/lib/download';
import {
  draftErrors,
  draftFrom,
  newDay,
  newExercise,
  payloadOf,
  type DayDraft,
  type ExerciseDraft,
  type RoutineDraft,
  type TrainerRoutine,
} from '@/lib/routine-builder';
import type { ExerciseInfo } from '@/lib/routines';
import { WEEK_DAYS } from '@/lib/schedule';
import type { StudentListItem } from '@/lib/trainer';
import { useIsWide } from '@/lib/use-wide';
import { userErrorMessage } from '@/lib/users';

const FIELD =
  'h-9 w-full min-w-0 rounded-[6px] border border-border bg-field px-2 font-mono text-xs text-text focus:border-accent focus:outline-none';
const ICON_BUTTON =
  'inline-flex size-7 cursor-pointer items-center justify-center rounded-[6px] border border-border text-text-muted hover:text-text focus-visible:outline-2 focus-visible:outline-accent disabled:cursor-default disabled:opacity-35';

const NUMBERS = [
  { field: 'sets', label: 'Series', mode: 'numeric' },
  { field: 'reps', label: 'Reps', mode: 'text' },
  { field: 'weightKg', label: 'Peso (kg)', mode: 'decimal' },
  { field: 'restSec', label: 'Desc. (s)', mode: 'numeric' },
] as const;

interface Props {
  students: StudentListItem[];
  /** Id de la rutina si ya está guardada. */
  routineId: string | null;
  initial: RoutineDraft;
}

/** Constructor de rutinas por días (Figma 11). */
export function RoutineBuilder({ students, routineId, initial }: Props) {
  const router = useRouter();
  const wide = useIsWide();
  const [draft, setDraft] = useState(initial);
  const [saved, setSaved] = useState(() => JSON.stringify(payloadOf(initial)));
  const [dayKey, setDayKey] = useState(initial.days[0]?.key ?? 0);
  const [errors, setErrors] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [downloading, setDownloading] = useState(false);
  // Tras un alta se llega con `?saved=1`. El constructor solo se monta en el cliente, ya con datos.
  const [notice, setNotice] = useState<string | null>(() =>
    routineId && window.location.search.includes('saved=1')
      ? 'Rutina creada. Tu alumno ya la puede ver.'
      : null,
  );
  const [catalogOpen, setCatalogOpen] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const closeCatalog = useCallback(() => setCatalogOpen(false), []);
  const closeLeaving = useCallback(() => setLeaving(false), []);

  const dirty = JSON.stringify(payloadOf(draft)) !== saved;

  // Aviso del navegador al recargar o cerrar con cambios sin guardar.
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const day = draft.days.find((d) => d.key === dayKey) ?? draft.days[0];
  const dayIndex = day ? draft.days.indexOf(day) : -1;
  const student = students.find((s) => s.id === draft.memberId);

  function change(patch: Partial<RoutineDraft>) {
    setNotice(null);
    setDraft((d) => ({ ...d, ...patch }));
  }
  function changeDay(patch: (current: DayDraft) => DayDraft) {
    if (!day) return;
    setNotice(null);
    const key = day.key;
    setDraft((d) => ({ ...d, days: d.days.map((x) => (x.key === key ? patch(x) : x)) }));
  }
  const changeExercise = (key: number, patch: Partial<ExerciseDraft>) =>
    changeDay((x) => ({
      ...x,
      exercises: x.exercises.map((e) => (e.key === key ? { ...e, ...patch } : e)),
    }));

  function move(index: number, delta: -1 | 1) {
    changeDay((x) => {
      const exercises = [...x.exercises];
      const [item] = exercises.splice(index, 1);
      exercises.splice(index + delta, 0, item!);
      return { ...x, exercises };
    });
  }

  function addDay() {
    const added = newDay(draft.days.length + 1);
    change({ days: [...draft.days, added] });
    setDayKey(added.key);
  }

  function removeDay() {
    if (!day) return;
    const days = draft.days.filter((x) => x.key !== day.key);
    change({ days });
    setDayKey(days[Math.max(0, dayIndex - 1)]?.key ?? 0);
  }

  function addExercise(exercise: ExerciseInfo) {
    if (!day) return;
    changeDay((x) => ({ ...x, exercises: [...x.exercises, newExercise(exercise)] }));
    setCatalogOpen(false);
  }

  async function save() {
    const problems = draftErrors(draft);
    setErrors(problems);
    setNotice(null);
    if (problems.length > 0) return;

    setSaving(true);
    try {
      const body = payloadOf(draft);
      if (routineId) {
        const routine = await api<TrainerRoutine>(`/trainer/routines/${routineId}`, {
          method: 'PUT',
          json: body,
        });
        // Las filas nuevas vuelven con su id: el próximo guardado las actualiza.
        const next = draftFrom(routine);
        setDraft(next);
        setSaved(JSON.stringify(payloadOf(next)));
        setDayKey(next.days[Math.max(0, dayIndex)]?.key ?? next.days[0]?.key ?? 0);
        setNotice('Rutina guardada. Tu alumno ya ve los cambios.');
      } else {
        const routine = await api<TrainerRoutine>('/trainer/routines', {
          method: 'POST',
          json: { ...body, memberId: draft.memberId },
        });
        setSaved(JSON.stringify(body));
        router.replace(`/trainer/routines/${routine.id}?saved=1`);
      }
    } catch (err) {
      setErrors([userErrorMessage(err, 'No se pudo guardar la rutina.')]);
    } finally {
      setSaving(false);
    }
  }

  async function downloadPdf() {
    if (!routineId) return;
    setDownloading(true);
    try {
      const { blob, filename } = await apiBlob(`/trainer/routines/${routineId}/pdf`);
      saveBlob(blob, filename ?? `rutina-${draft.name}.pdf`);
    } catch (err) {
      setErrors([describeApiError(err, 'No se pudo descargar el PDF.')]);
    } finally {
      setDownloading(false);
    }
  }

  return (
    <section className="flex min-h-dvh w-full flex-col gap-5 px-4 py-6 md:px-8 lg:px-10 lg:py-9">
      <header className="flex flex-wrap items-center justify-between gap-4 pr-12 md:pr-32">
        <div>
          <button
            type="button"
            onClick={() => (dirty ? setLeaving(true) : router.push('/trainer/routines'))}
            className="cursor-pointer text-[13px] text-text-muted hover:text-text focus-visible:outline-2 focus-visible:outline-accent"
          >
            ← Volver a mis rutinas
          </button>
          <h1 className="mt-1 font-display text-[28px] leading-tight font-medium tracking-[-0.02em] text-text lg:text-4xl">
            Constructor de rutinas
          </h1>
          <p className="mt-1.5 text-sm text-text-muted">
            {routineId ? 'Editando la rutina' : 'Nueva rutina'}
            {student && ` de ${student.fullName}`}
            {dirty && ' · Cambios sin guardar'}
          </p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          {routineId && (
            <Button
              variant="secondary"
              onClick={() => void downloadPdf()}
              loading={downloading}
              disabled={dirty}
              title={dirty ? 'Guardá los cambios para verlos en el PDF' : undefined}
              leftIcon={<Download aria-hidden="true" className="size-4" />}
            >
              Vista previa PDF
            </Button>
          )}
          <Button onClick={() => void save()} loading={saving}>
            Guardar rutina
          </Button>
        </div>
      </header>

      {notice && <Alert variant="success">{notice}</Alert>}
      {errors.length > 0 && (
        <Alert variant="danger" title="Todavía no se puede guardar">
          <ul>
            {errors.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        </Alert>
      )}

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
        <Card padding="lg" className="flex min-w-0 flex-col gap-4">
          <div className="grid gap-3 sm:grid-cols-2 2xl:grid-cols-[minmax(0,2fr)_minmax(0,1.3fr)_150px_150px]">
            <Input
              label="Nombre del plan"
              maxLength={120}
              value={draft.name}
              onChange={(e) => change({ name: e.target.value })}
            />
            <Select
              label="Alumno asignado"
              value={draft.memberId}
              onChange={(e) => change({ memberId: e.target.value })}
              disabled={routineId !== null}
              placeholder="Elegí un alumno"
              options={[
                ...students.map((s) => ({ value: s.id, label: s.fullName })),
                ...(draft.memberId && !student
                  ? [{ value: draft.memberId, label: 'Ya no es tu alumno' }]
                  : []),
              ]}
            />
            <Input
              label="Fecha de inicio"
              type="date"
              mono
              value={draft.startDate}
              onChange={(e) => change({ startDate: e.target.value })}
            />
            <Input
              label="Vigencia hasta"
              type="date"
              mono
              min={draft.startDate}
              value={draft.endDate}
              onChange={(e) => change({ endDate: e.target.value })}
            />
          </div>
          <Input
            label="Descripción / objetivo del bloque"
            maxLength={1000}
            value={draft.description}
            onChange={(e) => change({ description: e.target.value })}
          />

          <div
            role="group"
            aria-label="Días de entrenamiento"
            className="flex flex-wrap items-center gap-4 border-b border-border"
          >
            {draft.days.map((d, i) => (
              <button
                key={d.key}
                type="button"
                aria-pressed={d.key === day?.key}
                onClick={() => setDayKey(d.key)}
                className={cn(
                  '-mb-px cursor-pointer border-b-2 py-2.5 text-xs tracking-[0.06em] focus-visible:outline-2 focus-visible:outline-accent',
                  d.key === day?.key
                    ? 'border-accent text-text'
                    : 'border-transparent text-text-muted hover:text-text',
                )}
              >
                Día {i + 1} · {d.title || 'Sin título'}
              </button>
            ))}
            <button
              type="button"
              onClick={addDay}
              className="cursor-pointer py-2.5 text-xs tracking-[0.06em] text-accent-text focus-visible:outline-2 focus-visible:outline-accent"
            >
              + Día
            </button>
          </div>

          {!day ? (
            <p className="py-8 text-center text-sm text-text-muted">
              Agregá un día para empezar a sumar ejercicios.
            </p>
          ) : (
            <>
              <div className="flex flex-wrap items-end gap-3">
                <div className="min-w-48 flex-1">
                  <Input
                    label={`Título del día ${dayIndex + 1}`}
                    maxLength={120}
                    value={day.title}
                    onChange={(e) => changeDay((x) => ({ ...x, title: e.target.value }))}
                  />
                </div>
                <div className="w-44">
                  <Select
                    label="Día de la semana"
                    value={day.dayOfWeek === null ? '' : String(day.dayOfWeek)}
                    onChange={(e) =>
                      changeDay((x) => ({
                        ...x,
                        dayOfWeek: e.target.value === '' ? null : Number(e.target.value),
                      }))
                    }
                    options={[
                      { value: '', label: 'Sin día fijo' },
                      ...WEEK_DAYS.map((w) => ({ value: String(w.value), label: w.label })),
                    ]}
                  />
                </div>
                <Button variant="danger" onClick={removeDay}>
                  Quitar día
                </Button>
              </div>

              <div className="flex items-center justify-between gap-3">
                <p className="font-mono text-xs text-text">
                  {day.exercises.length} {day.exercises.length === 1 ? 'ejercicio' : 'ejercicios'}
                </p>
                {!wide && (
                  <Button variant="secondary" size="sm" onClick={() => setCatalogOpen(true)}>
                    + Agregar ejercicios
                  </Button>
                )}
              </div>

              <ol aria-label="Ejercicios del día">
                {day.exercises.map((e, i) => (
                  <li key={e.key} className="border-t border-border py-4">
                    <div className="flex items-start gap-3">
                      <div className="flex flex-col gap-1">
                        <button
                          type="button"
                          className={ICON_BUTTON}
                          onClick={() => move(i, -1)}
                          disabled={i === 0}
                          aria-label={`Subir ${e.name}`}
                        >
                          <ArrowUp aria-hidden="true" className="size-3.5" />
                        </button>
                        <button
                          type="button"
                          className={ICON_BUTTON}
                          onClick={() => move(i, 1)}
                          disabled={i === day.exercises.length - 1}
                          aria-label={`Bajar ${e.name}`}
                        >
                          <ArrowDown aria-hidden="true" className="size-3.5" />
                        </button>
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="text-[13px] font-medium text-text">
                              {i + 1}. {e.name}
                            </p>
                            <p className="font-mono text-[11px] text-text-muted">
                              #{e.exerciseExternalId}
                              {e.muscle && ` · ${e.muscle}`}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              changeDay((x) => ({
                                ...x,
                                exercises: x.exercises.filter((y) => y.key !== e.key),
                              }))
                            }
                            aria-label={`Quitar ${e.name}`}
                            className="cursor-pointer text-xs text-text-muted hover:text-danger-text focus-visible:outline-2 focus-visible:outline-accent"
                          >
                            Quitar
                          </button>
                        </div>
                        <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
                          {NUMBERS.map(({ field, label, mode }) => (
                            <label key={field} className="text-[11px] text-text-muted">
                              {label}
                              <input
                                className={cn(FIELD, 'mt-1')}
                                inputMode={mode}
                                value={e[field]}
                                onChange={(ev) =>
                                  changeExercise(e.key, { [field]: ev.target.value })
                                }
                              />
                            </label>
                          ))}
                        </div>
                        <input
                          className={cn(FIELD, 'mt-2 font-sans')}
                          aria-label={`Nota para ${e.name}`}
                          placeholder="Nota del entrenador para el alumno…"
                          maxLength={500}
                          value={e.notes}
                          onChange={(ev) => changeExercise(e.key, { notes: ev.target.value })}
                        />
                      </div>
                    </div>
                  </li>
                ))}
              </ol>
            </>
          )}

          <p className="text-[13px] text-text-muted">
            Definí series, repeticiones, carga y descanso. Al quitar un ejercicio o un día se borran
            los registros que el alumno había marcado en él.
          </p>
        </Card>

        {wide && (
          <aside aria-label="Catálogo de ejercicios">
            <Card padding="lg">
              <CatalogPicker onAdd={addExercise} />
            </Card>
          </aside>
        )}
      </div>

      {!wide && (
        <Drawer open={catalogOpen} onClose={closeCatalog} title="Agregar ejercicios">
          <CatalogPicker onAdd={addExercise} />
        </Drawer>
      )}

      <Modal
        open={leaving}
        onClose={closeLeaving}
        title="Salir sin guardar"
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={closeLeaving}>
              Seguir editando
            </Button>
            <Button variant="danger" onClick={() => router.push('/trainer/routines')}>
              Descartar cambios
            </Button>
          </>
        }
      >
        <p className="text-text-secondary">Los cambios sin guardar de esta rutina se pierden.</p>
      </Modal>
    </section>
  );
}
