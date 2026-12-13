'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Alert, Badge, Button, Card, cn, Input, Modal, Pagination, Tabs } from '@/components/ui';
import { api, apiBlob, describeApiError } from '@/lib/api';
import { saveBlob } from '@/lib/download';
import { localDateKey } from '@/lib/home';
import { routineStructure, validityLabel, type TrainerRoutine } from '@/lib/routine-builder';
import { fetchStudents, scheduleDayList, type StudentListItem } from '@/lib/trainer';

const PAGE_SIZE = 7;
const NEW_HREF = '/trainer/routines/new';

type Tab = 'ALL' | 'ACTIVE' | 'INACTIVE';

const ACTION =
  'inline-flex h-7 cursor-pointer items-center rounded-[6px] border border-border bg-surface-muted px-2.5 text-[11px] font-medium text-text hover:border-border-strong focus-visible:outline-2 focus-visible:outline-accent disabled:cursor-wait disabled:opacity-50';
const COLUMNS =
  'lg:grid lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_190px_180px_90px_250px] lg:items-center lg:gap-3';

const slashed = (key: string) => key.split('-').reverse().join('/');

/** Gestión de rutinas del entrenador (Figma 22). */
export default function TrainerRoutinesPage() {
  const [today] = useState(() => localDateKey(new Date()));
  const [routines, setRoutines] = useState<TrainerRoutine[] | null>(null);
  const [students, setStudents] = useState<StudentListItem[]>([]);
  const [version, setVersion] = useState(0);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [tab, setTab] = useState<Tab>('ALL');
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<TrainerRoutine | null>(null);
  const closeDelete = useCallback(() => setDeleting(null), []);

  useEffect(() => {
    let stale = false;
    Promise.all([api<TrainerRoutine[]>('/trainer/routines'), fetchStudents()])
      .then(([list, members]) => {
        if (stale) return;
        setRoutines(list);
        setStudents(members);
      })
      .catch((err: unknown) => {
        if (!stale) setLoadError(describeApiError(err, 'No se pudieron cargar las rutinas.'));
      });
    return () => {
      stale = true;
    };
  }, [version]);

  const studentOf = (id: string) => students.find((s) => s.id === id);
  const all = routines ?? [];
  const active = all.filter((r) => r.active).length;
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  const filtered = all.filter((r) => {
    if (tab === 'ACTIVE' && !r.active) return false;
    if (tab === 'INACTIVE' && r.active) return false;
    const haystack =
      `${r.name} ${r.description ?? ''} ${studentOf(r.memberId)?.fullName ?? ''}`.toLowerCase();
    return words.every((w) => haystack.includes(w));
  });
  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const current = Math.min(page, totalPages);
  const visible = filtered.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE);

  async function act(id: string, task: () => Promise<unknown>, fallback: string, done?: string) {
    setBusy(id);
    setActionError(null);
    setNotice(null);
    try {
      await task();
      if (done) {
        setNotice(done);
        setVersion((v) => v + 1);
      }
    } catch (err) {
      setActionError(describeApiError(err, fallback));
    } finally {
      setBusy(null);
    }
  }

  const toggle = (r: TrainerRoutine) =>
    act(
      r.id,
      () => api(`/trainer/routines/${r.id}`, { method: 'PUT', json: { active: !r.active } }),
      'No se pudo cambiar el estado.',
      `"${r.name}" quedó ${r.active ? 'inactiva' : 'activa'}.`,
    );

  const pdf = (r: TrainerRoutine) =>
    act(
      r.id,
      async () => {
        const { blob, filename } = await apiBlob(`/trainer/routines/${r.id}/pdf`);
        saveBlob(blob, filename ?? `rutina-${r.name}.pdf`);
      },
      'No se pudo descargar el PDF.',
    );

  async function remove(r: TrainerRoutine) {
    setDeleting(null);
    await act(
      r.id,
      () => api(`/trainer/routines/${r.id}`, { method: 'DELETE' }),
      'No se pudo eliminar la rutina.',
      `"${r.name}" fue eliminada.`,
    );
  }

  return (
    <section className="flex min-h-dvh w-full flex-col gap-5 px-4 py-6 md:px-8 lg:px-10 lg:py-9">
      <header className="flex flex-wrap items-center justify-between gap-4 pr-12 md:pr-32">
        <div>
          <h1 className="font-display text-[28px] leading-tight font-medium tracking-[-0.02em] text-text lg:text-4xl">
            Planes y rutinas de entrenamiento
          </h1>
          <p className="mt-1.5 text-sm text-text-muted">
            Consultá los planes de tus alumnos, controlá vigencias, exportá PDF o abrí el
            constructor.
          </p>
        </div>
        <Link
          href={NEW_HREF}
          className="inline-flex h-11 items-center rounded-[8px] bg-accent px-5 text-sm font-medium text-accent-fg hover:bg-accent-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          + Crear nueva rutina
        </Link>
      </header>

      {notice && <Alert variant="success">{notice}</Alert>}
      {actionError && <Alert variant="danger">{actionError}</Alert>}

      {loadError ? (
        <Alert variant="danger">{loadError}</Alert>
      ) : !routines ? (
        <p className="py-16 text-center text-sm text-text-muted">Cargando las rutinas…</p>
      ) : (
        <Card padding="lg" className="flex flex-col gap-4">
          <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
            <div className="xl:w-[520px]">
              <Input
                aria-label="Buscar rutina"
                type="search"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Buscar por plan, objetivo o alumno…"
              />
            </div>
            <Tabs
              ariaLabel="Estado de las rutinas"
              items={[
                { id: 'ALL', label: 'Todas', count: all.length },
                { id: 'ACTIVE', label: 'Activas', count: active },
                { id: 'INACTIVE', label: 'Inactivas / Historial', count: all.length - active },
              ]}
              value={tab}
              onChange={(next) => {
                setTab(next);
                setPage(1);
              }}
            />
          </div>

          {visible.length === 0 ? (
            <p className="py-10 text-center text-sm text-text-muted">
              {all.length === 0
                ? 'Todavía no armaste ninguna rutina.'
                : 'No hay rutinas que coincidan.'}
            </p>
          ) : (
            <div>
              <div
                className={cn(
                  'hidden border-b border-border py-3 font-mono text-[11px] text-text-muted uppercase',
                  COLUMNS,
                )}
              >
                <span>Plan / Descripción</span>
                <span>Alumno asignado</span>
                <span>Vigencia</span>
                <span>Estructura</span>
                <span>Estado</span>
                <span>Acciones</span>
              </div>
              <ul aria-label="Rutinas">
                {visible.map((r) => {
                  const member = studentOf(r.memberId);
                  const size = routineStructure(r);
                  return (
                    <li
                      key={r.id}
                      className={cn('flex flex-col gap-2.5 border-b border-border py-4', COLUMNS)}
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-text">{r.name}</p>
                        <p className="truncate text-xs text-text-muted">{r.description ?? '—'}</p>
                      </div>
                      <div className="min-w-0">
                        <p className="truncate text-[13px] text-text">
                          {member?.fullName ?? 'Ya no es tu alumno'}
                        </p>
                        {member && (
                          <p className="font-mono text-[11px] text-text-muted">
                            {scheduleDayList(member.schedules)}
                          </p>
                        )}
                      </div>
                      <div>
                        <p className="font-mono text-xs text-text">
                          {slashed(r.startDate)} – {r.endDate ? slashed(r.endDate) : 'sin fin'}
                        </p>
                        <p className="text-[11px] text-text-muted">{validityLabel(r, today)}</p>
                      </div>
                      <div>
                        <p className="font-mono text-xs text-text">
                          {size.days} {size.days === 1 ? 'día' : 'días'} · {size.exercises}{' '}
                          {size.exercises === 1 ? 'ejercicio' : 'ejercicios'}
                        </p>
                        <p className="text-[11px] text-text-muted">{size.sets} series semanales</p>
                      </div>
                      <div>
                        <Badge size="sm" dot variant={r.active ? 'accent' : 'neutral'}>
                          {r.active ? 'Activa' : 'Inactiva'}
                        </Badge>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        <Link href={`/trainer/routines/${r.id}`} className={ACTION}>
                          Editar
                        </Link>
                        <button
                          type="button"
                          className={ACTION}
                          disabled={busy === r.id}
                          onClick={() => void toggle(r)}
                        >
                          {r.active ? 'Desactivar' : 'Activar'}
                        </button>
                        <button
                          type="button"
                          className={ACTION}
                          disabled={busy === r.id}
                          onClick={() => void pdf(r)}
                        >
                          PDF
                        </button>
                        <button
                          type="button"
                          className={cn(ACTION, 'text-danger-text')}
                          disabled={busy === r.id}
                          onClick={() => setDeleting(r)}
                        >
                          Eliminar
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          {filtered.length > PAGE_SIZE && (
            <Pagination
              page={current}
              totalPages={totalPages}
              totalItems={filtered.length}
              pageSize={PAGE_SIZE}
              onPageChange={setPage}
            />
          )}
        </Card>
      )}

      <Modal
        open={deleting !== null}
        onClose={closeDelete}
        title="Eliminar rutina"
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={closeDelete}>
              Cancelar
            </Button>
            <Button variant="danger" onClick={() => deleting && void remove(deleting)}>
              Eliminar definitivamente
            </Button>
          </>
        }
      >
        <p className="text-text-secondary">
          Se borra &quot;{deleting?.name}&quot; junto con el historial de entrenamientos que el
          alumno marcó en ella. No se puede deshacer. Si querés conservarlo, desactivala.
        </p>
      </Modal>
    </section>
  );
}
