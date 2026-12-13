'use client';

import { Suspense, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { RoutineBuilder } from '@/components/trainer/RoutineBuilder';
import { Alert } from '@/components/ui';
import { describeApiError } from '@/lib/api';
import { localDateKey } from '@/lib/home';
import { emptyDraft, type RoutineDraft } from '@/lib/routine-builder';
import { fetchStudents, type StudentListItem } from '@/lib/trainer';

function NewRoutine() {
  const member = useSearchParams().get('member');
  const [data, setData] = useState<{ students: StudentListItem[]; draft: RoutineDraft } | null>(
    null,
  );
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let stale = false;
    fetchStudents()
      .then((students) => {
        // Solo se preselecciona un alumno propio.
        const chosen = students.some((s) => s.id === member) ? member! : '';
        if (!stale) setData({ students, draft: emptyDraft(chosen, localDateKey(new Date())) });
      })
      .catch((err: unknown) => {
        if (!stale) setError(describeApiError(err, 'No se pudieron cargar tus alumnos.'));
      });
    return () => {
      stale = true;
    };
  }, [member]);

  if (error)
    return (
      <Alert variant="danger" className="m-6">
        {error}
      </Alert>
    );
  if (!data) return <p className="py-20 text-center text-sm text-text-muted">Cargando…</p>;
  return <RoutineBuilder students={data.students} routineId={null} initial={data.draft} />;
}

export default function NewRoutinePage() {
  return (
    <Suspense fallback={null}>
      <NewRoutine />
    </Suspense>
  );
}
