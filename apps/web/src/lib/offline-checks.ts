/** Cola local de checks hechos sin conexión y su sincronización por lotes. */
import { api, ApiError } from './api';

export interface QueuedCheck {
  clientId: string;
  routineDayId: string;
  routineExerciseId: string | null;
  completedAt: string;
}

export interface FlushResult {
  synced: number;
  discarded: number;
}

const STORAGE_KEY = 'gt_offline_checks';
/** Máximo de checks por lote que acepta la API. */
const BATCH_SIZE = 100;

let flushing = false;

export function readQueue(): QueuedCheck[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? (parsed as QueuedCheck[]) : [];
  } catch {
    return [];
  }
}

function writeQueue(queue: QueuedCheck[]): void {
  try {
    if (queue.length === 0) window.localStorage.removeItem(STORAGE_KEY);
    else window.localStorage.setItem(STORAGE_KEY, JSON.stringify(queue));
  } catch {
    // Sin espacio o storage bloqueado: la cola queda como estaba.
  }
}

/** Guarda un check para sincronizarlo más tarde. Si el `clientId` ya está, no lo repite. */
export function enqueueCheck(check: QueuedCheck): void {
  const queue = readQueue();
  if (queue.some((c) => c.clientId === check.clientId)) return;
  writeQueue([...queue, check]);
}

export const pendingCount = (): number => readQueue().length;

export function isOffline(): boolean {
  return typeof navigator !== 'undefined' && navigator.onLine === false;
}

/** Fallo de conexión (no una respuesta del servidor): el check se guarda para más tarde. */
export function isNetworkError(err: unknown): boolean {
  return err instanceof ApiError && err.code === 'NETWORK_ERROR';
}

function removeFromQueue(clientIds: Set<string>): void {
  writeQueue(readQueue().filter((c) => !clientIds.has(c.clientId)));
}

const sendChecks = (checks: QueuedCheck[]) =>
  api('/me/routines/checks/batch', { method: 'POST', json: { checks } });

/** Envía un lote. Devuelve `false` si hay que frenar (sin conexión u otro error del servidor). */
async function sendBatch(batch: QueuedCheck[], result: FlushResult): Promise<boolean> {
  try {
    await sendChecks(batch);
    removeFromQueue(new Set(batch.map((c) => c.clientId)));
    result.synced += batch.length;
    return true;
  } catch (err) {
    if (!(err instanceof ApiError) || err.status !== 404) return false;
  }

  // Un día o ejercicio inexistente (por ejemplo, cambió la rutina) hace fallar todo el lote:
  // se reintenta de a uno y se descartan solo los inválidos.
  for (const check of batch) {
    try {
      await sendChecks([check]);
      result.synced += 1;
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) result.discarded += 1;
      else return false;
    }
    removeFromQueue(new Set([check.clientId]));
  }
  return true;
}

/** Sincroniza la cola en lotes de hasta 100. Lo que no se pudo enviar queda guardado. */
export async function flushQueue(): Promise<FlushResult> {
  const result: FlushResult = { synced: 0, discarded: 0 };
  if (flushing) return result;
  flushing = true;
  try {
    for (;;) {
      const batch = readQueue().slice(0, BATCH_SIZE);
      if (batch.length === 0) break;
      if (!(await sendBatch(batch, result))) break;
    }
  } finally {
    flushing = false;
  }
  return result;
}
/** Borra la cola pendiente y la rutina guardada en caché. Se usa al cerrar sesión. */
export async function clearOfflineData(): Promise<void> {
  writeQueue([]);
  try {
    if ('caches' in window) await caches.delete('gt-routines-v1');
  } catch {
    // Si el navegador no deja borrar el caché, no se interrumpe el cierre de sesión.
  }
}
