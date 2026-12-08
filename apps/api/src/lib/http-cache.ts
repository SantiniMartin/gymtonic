import crypto from 'node:crypto';
import type { Request, Response } from 'express';

/**
 * Políticas de caché HTTP pensadas para la PWA:
 * - Rutinas: privadas por usuario; se guardan para lectura offline (`stale-if-error`) pero
 *   revalidan siempre con `If-None-Match` cuando hay red para reflejar cambios al instante.
 * - Ejercicios y filtros: catálogo cacheable en el dispositivo con revalidación en segundo plano.
 */
export const CACHE_CONTROL = {
  ROUTINES: 'private, max-age=0, must-revalidate, stale-if-error=86400',
  EXERCISES: 'private, max-age=3600, stale-while-revalidate=86400',
} as const;

/** Calcula un ETag débil determinístico (SHA-256 base64url) a partir del payload JSON. */
export function computeJsonEtag(payload: unknown): string {
  const serialized = JSON.stringify(payload);
  const hash = crypto.createHash('sha256').update(serialized).digest('base64url').slice(0, 27);
  return `W/"${hash}"`;
}

function stripWeakPrefix(tag: string): string {
  return tag.trim().replace(/^W\//i, '');
}

/**
 * Evalúa `If-None-Match` con comparación débil (RFC 9110 §8.8.3.2 para GET/HEAD).
 * Soporta múltiples ETags separados por coma y el comodín `*`.
 */
export function matchesIfNoneMatch(headerValue: string | undefined, currentEtag: string): boolean {
  if (!headerValue) return false;
  const trimmed = headerValue.trim();
  if (!trimmed) return false;
  if (trimmed === '*') return true;

  const target = stripWeakPrefix(currentEtag);
  return trimmed
    .split(',')
    .map((candidate) => stripWeakPrefix(candidate))
    .some((candidate) => candidate === target);
}

/**
 * Envía una respuesta JSON con `ETag`, `Cache-Control` y `Vary: Authorization`.
 * Si el cliente envía un `If-None-Match` coincidente, responde `304 Not Modified` sin cuerpo.
 */
export function sendCachedJson(
  req: Request,
  res: Response,
  payload: unknown,
  cacheControl: string,
): void {
  const etag = computeJsonEtag(payload);

  res.setHeader('Cache-Control', cacheControl);
  res.setHeader('ETag', etag);
  res.vary('Authorization');

  if (matchesIfNoneMatch(req.headers['if-none-match'], etag)) {
    res.status(304).end();
    return;
  }

  res.json(payload);
}
