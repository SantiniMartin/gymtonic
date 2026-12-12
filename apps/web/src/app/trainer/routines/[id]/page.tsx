'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { RoutineBuilder } from '@/components/trainer/RoutineBuilder';
import { Alert } from '@/components/ui';
import { api, describeApiError } from '@/lib/api';
import { draftFrom, type RoutineDraft, type TrainerRoutine } from '@/lib/routine-builder';
import { fetchStudents, type StudentListItem } from '@/lib/trainer';

type Loaded = { id: string } & (
  { students: StudentListItem[]; draft: RoutineDraft } | { error: string }
);

export default function EditRoutinePage() {
  const { id } = useParams<{ id: string }>();
  const [loaded, setLoaded] = useState<Loaded | null>(null);

  useEffect(() => {
    let stale = false;
    Promise.all([api<TrainerRoutine>(`/trainer/routines/${id}`), fetchStudents()])
      .then(([routine, students]) => {
        if (!stale) setLoaded({ id, students, draft: draftFrom(routine) });
      })
      .catch((err: unknown) => {
        if (!stale) setLoaded({ id, error: describeApiError(err, 'No se pudo abrir la rutina.') });
      });
    return () => {
      stale = true;
    };
  }, [id]);

  if (loaded?.id !== id) {
    return <p className="py-20 text-center text-sm text-text-muted">Cargando la rutina…</p>;
  }
  if ('error' in loaded) {
    return (
      <div className="flex flex-col gap-3 p-6">
        <Alert variant="danger">{loaded.error}</Alert>
        <Link href="/trainer/routines" className="text-sm text-accent-text">
          ← Volver a mis rutinas
        </Link>
      </div>
    );
  }
  return (
    <RoutineBuilder key={id} students={loaded.students} routineId={id} initial={loaded.draft} />
  );
}
