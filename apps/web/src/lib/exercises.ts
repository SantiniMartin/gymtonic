/** Catálogo de ejercicios: tipos y armado de la consulta. */
import type { ExerciseInfo } from './routines';

export const PAGE_SIZE = 6;

export interface ExerciseQuery {
  search: string;
  bodyPart: string;
  target: string;
  equipment: string;
  page: number;
}

export interface ExerciseFilterOptions {
  bodyParts: string[];
  equipments: string[];
  targetMuscles: string[];
}

export interface ExercisePage {
  items: ExerciseInfo[];
  total: number;
  page: number;
  pageSize: number;
}

export const EMPTY_QUERY: ExerciseQuery = {
  search: '',
  bodyPart: '',
  target: '',
  equipment: '',
  page: 1,
};

export const hasFilters = (q: ExerciseQuery): boolean =>
  Boolean(q.search || q.bodyPart || q.target || q.equipment);

/** Ruta de `GET /api/exercises` para una consulta (omite los filtros vacíos). */
export function exercisesPath(q: ExerciseQuery): string {
  const params = new URLSearchParams();
  for (const field of ['search', 'bodyPart', 'target', 'equipment'] as const) {
    if (q[field]) params.set(field, q[field]);
  }
  params.set('page', String(q.page));
  params.set('pageSize', String(PAGE_SIZE));
  return `/exercises?${params.toString()}`;
}
