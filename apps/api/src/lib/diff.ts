import type { Prisma } from '@prisma/client';

type JsonFields = Record<string, Prisma.InputJsonValue | null>;

/** Resultado de comparar dos versiones de un registro: solo los campos que cambiaron. */
export interface FieldsDiff {
  before: JsonFields;
  after: JsonFields;
}

/**
 * Compara `before` y `after` en los campos indicados y devuelve solo los que cambiaron.
 * Se usa para guardar en la auditoría qué se modificó (por eso el resultado es JSON).
 * Pensado para campos simples: textos, números, booleanos o null.
 *
 *   diffFields({ name: 'Ana', phone: null }, { name: 'Ana', phone: '123' }, ['name', 'phone'])
 *   // → { before: { phone: null }, after: { phone: '123' } }
 */
export function diffFields<T extends object>(
  before: T,
  after: Partial<T>,
  fields: readonly (keyof T & string)[],
): FieldsDiff {
  const diff: FieldsDiff = { before: {}, after: {} };
  for (const field of fields) {
    if (before[field] !== after[field]) {
      diff.before[field] = before[field] as Prisma.InputJsonValue | null;
      diff.after[field] = after[field] as Prisma.InputJsonValue | null;
    }
  }
  return diff;
}

/** true si el diff no tiene ningún cambio. */
export function isEmptyDiff(diff: FieldsDiff): boolean {
  return Object.keys(diff.after).length === 0;
}
