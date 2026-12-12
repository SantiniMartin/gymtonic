'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { StudentPanel } from '@/components/trainer/StudentPanel';
import { Alert, Card, cn, Drawer, Input } from '@/components/ui';
import { api, describeApiError } from '@/lib/api';
import {
  filterStudents,
  scheduleSummary,
  type StudentFilter,
  type StudentListItem,
} from '@/lib/trainer';
import { useIsWide } from '@/lib/use-wide';

const PAGE_SIZE = 100;

/** Trae todos los alumnos del entrenador: los filtros y la búsqueda se resuelven en el momento. */
async function fetchStudents(): Promise<StudentListItem[]> {
  const students: StudentListItem[] = [];
  for (let page = 1; ; page++) {
    const res = await api<{ items: StudentListItem[]; total: number }>(
      `/trainer/students?page=${page}&pageSize=${PAGE_SIZE}`,
    );
    students.push(...res.items);
    if (students.length >= res.total || res.items.length === 0) return students;
  }
}

/** Mis alumnos (Figma 10). */
export default function TrainerStudentsPage() {
  const wide = useIsWide();
  const [weekday] = useState(() => new Date().getDay());
  const [students, setStudents] = useState<StudentListItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<StudentFilter>('ALL');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const closeDrawer = useCallback(() => setDrawerOpen(false), []);

  useEffect(() => {
    let stale = false;
    fetchStudents()
      .then((list) => {
        if (!stale) setStudents(list);
      })
      .catch((err: unknown) => {
        if (!stale) setError(describeApiError(err, 'No se pudieron cargar tus alumnos.'));
      });
    return () => {
      stale = true;
    };
  }, []);

  const all = students ?? [];
  const count = (f: StudentFilter) => filterStudents(all, f, '', weekday).length;
  const visible = filterStudents(all, filter, search, weekday);
  // En escritorio siempre hay una ficha abierta: la elegida o la primera de la lista.
  const selected = visible.find((s) => s.id === selectedId) ?? (wide ? visible[0] : undefined);
  const openId = wide ? selected?.id : selectedId;

  const filters: { id: StudentFilter; label: string }[] = [
    { id: 'ALL', label: `Todos (${count('ALL')})` },
    { id: 'TODAY', label: `Hoy (${count('TODAY')})` },
    { id: 'NO_ROUTINE', label: `Sin rutina (${count('NO_ROUTINE')})` },
  ];

  return (
    <section className="flex min-h-dvh w-full flex-col gap-6 px-4 py-6 md:px-8 lg:px-10 lg:py-9">
      {/* El margen derecho deja lugar al botón de avisos, fijo arriba a la derecha. */}
      <header className="flex flex-wrap items-center justify-between gap-4 pr-12 md:pr-32">
        <div>
          <h1 className="font-display text-[28px] leading-tight font-medium tracking-[-0.02em] text-text lg:text-4xl">
            Mis alumnos asignados
          </h1>
          {students && (
            <p className="mt-2 font-mono text-sm text-text">
              {all.length} {all.length === 1 ? 'socio' : 'socios'} bajo tu seguimiento ·{' '}
              {count('TODAY')} {count('TODAY') === 1 ? 'entrena' : 'entrenan'} hoy
            </p>
          )}
        </div>
        <Link
          href={openId ? `/trainer/routines?member=${openId}` : '/trainer/routines'}
          className="inline-flex h-12 items-center rounded-[8px] bg-accent px-5 text-sm font-medium text-accent-fg hover:bg-accent-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          + Crear nueva rutina
        </Link>
      </header>

      {error ? (
        <Alert variant="danger">{error}</Alert>
      ) : !students ? (
        <p className="py-16 text-center text-sm text-text-muted">Cargando tus alumnos…</p>
      ) : students.length === 0 ? (
        <Card padding="lg" className="text-center">
          <p className="font-display text-lg font-medium text-text">
            Todavía no tenés alumnos asignados
          </p>
          <p className="mt-1 text-sm text-text-muted">
            Cuando un socio te elija como entrenador, lo vas a ver acá.
          </p>
        </Card>
      ) : (
        <div className="grid items-start gap-6 xl:grid-cols-[360px_minmax(0,1fr)]">
          <Card padding="lg" className="flex flex-col gap-4">
            <Input
              aria-label="Buscar alumno"
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar alumno por nombre o email…"
            />
            <div role="group" aria-label="Filtros de alumnos" className="flex flex-wrap gap-4">
              {filters.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  aria-pressed={filter === f.id}
                  onClick={() => setFilter(f.id)}
                  className={cn(
                    'cursor-pointer py-1 text-xs tracking-[0.06em] focus-visible:outline-2 focus-visible:outline-accent',
                    filter === f.id
                      ? 'border-b-2 border-accent text-text'
                      : 'border-b-2 border-transparent text-text-muted hover:text-text',
                  )}
                >
                  {f.label}
                </button>
              ))}
            </div>
            {visible.length === 0 ? (
              <p className="py-6 text-center text-sm text-text-muted">
                No hay alumnos que coincidan.
              </p>
            ) : (
              <ul aria-label="Alumnos">
                {visible.map((s) => (
                  <li key={s.id}>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedId(s.id);
                        setDrawerOpen(true);
                      }}
                      aria-current={selected?.id === s.id || undefined}
                      className={cn(
                        'flex w-full cursor-pointer flex-col gap-2 rounded-[10px] border px-3 py-4 text-left focus-visible:outline-2 focus-visible:outline-accent',
                        selected?.id === s.id
                          ? 'border-border bg-surface-muted'
                          : 'border-transparent border-b-border hover:bg-surface-muted',
                      )}
                    >
                      <span className="flex items-start justify-between gap-2">
                        <span className="font-display text-[17px] leading-tight font-medium text-text">
                          {s.fullName}
                        </span>
                        <span
                          className={cn(
                            'shrink-0 font-mono text-[11px]',
                            s.feeStatus === 'IN_DEBT' ? 'text-warning-text' : 'text-text-muted',
                          )}
                        >
                          {!s.activeRoutine
                            ? 'Sin rutina'
                            : s.feeStatus === 'IN_DEBT'
                              ? 'Adeuda'
                              : 'Al día'}
                        </span>
                      </span>
                      <span className="text-xs text-text-muted">
                        {s.activeRoutine?.name ?? 'Pendiente de asignar'}
                      </span>
                      <span className="font-mono text-xs text-text">
                        {scheduleSummary(s.schedules)}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          {wide && (
            <section aria-label="Ficha del alumno" className="min-w-0">
              <Card padding="lg">
                {selected ? (
                  <StudentPanel key={selected.id} studentId={selected.id} />
                ) : (
                  <p className="py-12 text-center text-sm text-text-muted">
                    No hay alumnos para mostrar con este filtro.
                  </p>
                )}
              </Card>
            </section>
          )}
        </div>
      )}

      {!wide && (
        <Drawer
          open={drawerOpen && selectedId !== null}
          onClose={closeDrawer}
          title="Ficha del alumno"
        >
          {selectedId && <StudentPanel key={selectedId} studentId={selectedId} />}
        </Drawer>
      )}
    </section>
  );
}
