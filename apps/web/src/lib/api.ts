/**
 * Cliente HTTP del frontend.
 *
 * - El access token vive solo en memoria (nunca en localStorage).
 * - El refresh token viaja en la cookie httpOnly `gt_refresh` (path `/api/auth`), mismo origen
 *   gracias al rewrite de `next.config.ts`.
 * - Ante un `401`, se intenta UN refresh y se reintenta la petición original una sola vez.
 * - Los refresh simultáneos se agrupan en una única petición: el backend rota el refresh token y
 *   revoca la sesión entera si detecta que se reutiliza uno ya rotado.
 */

export type Role = 'ADMIN' | 'TRAINER' | 'MEMBER';

/** Respuesta de `GET /api/auth/me` (y `user` de login/refresh). */
export interface AuthUser {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  fullName: string;
  phone: string | null;
  role: Role;
  /** Solo aplica a MEMBER; `null` para ADMIN y TRAINER. */
  onboardingCompleted: boolean | null;
}

/** Respuesta de `POST /api/auth/login` y `POST /api/auth/refresh`. */
export interface AuthResponse {
  accessToken: string;
  user: AuthUser;
}

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly code?: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export interface ApiOptions extends Omit<RequestInit, 'body'> {
  /** Cuerpo a serializar como JSON. */
  json?: unknown;
  /** Cuerpo crudo (FormData, Blob…), para casos que no son JSON. */
  body?: BodyInit | null;
  /** Si es `false`, no se envía el Bearer ni se intenta refrescar ante un 401. Por defecto `true`. */
  auth?: boolean;
  /** Prefijo de la URL. Por defecto `/api` (proxy a la API); `''` para endpoints propios del web. */
  baseUrl?: string;
}

/** Endpoints donde un 401 es una respuesta esperada y no tiene sentido refrescar la sesión. */
const NO_REFRESH_PATHS = [
  '/auth/login',
  '/auth/refresh',
  '/auth/logout',
  '/auth/forgot-password',
  '/auth/reset-password',
];

let accessToken: string | null = null;
let refreshPromise: Promise<AuthResponse> | null = null;
const sessionListeners = new Set<(user: AuthUser | null) => void>();

export function getAccessToken(): string | null {
  return accessToken;
}

export function setAccessToken(token: string | null): void {
  accessToken = token;
}

/** Se notifica cuando la sesión cambia fuera del AuthContext (refresh automático o expiración). */
export function onSessionChange(listener: (user: AuthUser | null) => void): () => void {
  sessionListeners.add(listener);
  return () => {
    sessionListeners.delete(listener);
  };
}

function emitSession(user: AuthUser | null) {
  for (const listener of sessionListeners) listener(user);
}

async function parseBody(res: Response): Promise<unknown> {
  if (res.status === 204 || res.status === 205) return null;
  const text = await res.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

async function request<T>(path: string, options: ApiOptions): Promise<T> {
  const { json, body, auth = true, baseUrl = '/api', headers, ...init } = options;
  const finalHeaders = new Headers(headers);

  let finalBody: BodyInit | null | undefined = body;
  if (json !== undefined) {
    finalHeaders.set('Content-Type', 'application/json');
    finalBody = JSON.stringify(json);
  }
  if (auth && accessToken) {
    finalHeaders.set('Authorization', `Bearer ${accessToken}`);
  }

  let res: Response;
  try {
    res = await fetch(`${baseUrl}${path}`, {
      credentials: 'include',
      ...init,
      headers: finalHeaders,
      body: finalBody,
    });
  } catch {
    throw new ApiError(0, 'No se pudo conectar con el servidor', 'NETWORK_ERROR');
  }

  const data = await parseBody(res);
  if (!res.ok) {
    const err = (data as { error?: { code?: string; message?: string; details?: unknown } } | null)
      ?.error;
    throw new ApiError(
      res.status,
      err?.message || res.statusText || 'Error',
      err?.code,
      err?.details,
    );
  }
  return data as T;
}

/**
 * Pide un access token nuevo con la cookie de refresh. Si ya hay un refresh en curso, devuelve
 * esa misma promesa en lugar de lanzar otro.
 */
export function refreshSession(): Promise<AuthResponse> {
  if (!refreshPromise) {
    const tokenAtStart = accessToken;
    refreshPromise = request<AuthResponse>('/auth/refresh', { method: 'POST', auth: false })
      .then((res) => {
        accessToken = res.accessToken;
        return res;
      })
      .catch((err: unknown) => {
        // Si mientras tanto se inició sesión, ese token nuevo no se toca.
        if (accessToken === tokenAtStart) accessToken = null;
        throw err;
      })
      .finally(() => {
        refreshPromise = null;
      });
  }
  return refreshPromise;
}

export async function api<T>(path: string, options: ApiOptions = {}): Promise<T> {
  try {
    return await request<T>(path, options);
  } catch (err) {
    const canRefresh =
      err instanceof ApiError &&
      err.status === 401 &&
      options.auth !== false &&
      !NO_REFRESH_PATHS.includes(path);
    if (!canRefresh) throw err;

    let session: AuthResponse;
    try {
      session = await refreshSession();
    } catch {
      emitSession(null);
      throw err;
    }
    emitSession(session.user);
    return request<T>(path, options);
  }
}

/** Descarga un archivo binario autenticado (por ejemplo un PDF). Reintenta una vez tras un 401. */
export async function apiBlob(path: string): Promise<{ blob: Blob; filename: string | null }> {
  const attempt = async () => {
    const headers = new Headers();
    if (accessToken) headers.set('Authorization', `Bearer ${accessToken}`);
    try {
      return await fetch(`/api${path}`, { credentials: 'include', headers });
    } catch {
      throw new ApiError(0, 'No se pudo conectar con el servidor', 'NETWORK_ERROR');
    }
  };

  let res = await attempt();
  if (res.status === 401) {
    try {
      emitSession((await refreshSession()).user);
    } catch {
      emitSession(null);
      throw new ApiError(401, 'Tu sesión venció', 'UNAUTHORIZED');
    }
    res = await attempt();
  }
  if (!res.ok) {
    const data = (await parseBody(res)) as { error?: { code?: string; message?: string } } | null;
    throw new ApiError(
      res.status,
      data?.error?.message || res.statusText || 'Error',
      data?.error?.code,
    );
  }

  const match = /filename="?([^";]+)"?/i.exec(res.headers.get('Content-Disposition') ?? '');
  return { blob: await res.blob(), filename: match?.[1] ?? null };
}

/** Mensaje legible en español para mostrar en la interfaz. */
export function describeApiError(err: unknown, fallback = 'Ocurrió un error inesperado'): string {
  if (!(err instanceof ApiError)) return fallback;
  if (err.code === 'NETWORK_ERROR')
    return 'No se pudo conectar con el servidor. Revisá tu conexión.';
  if (err.status === 429)
    return err.message || 'Demasiados intentos. Probá de nuevo en unos minutos.';
  if (err.status >= 500) return 'El servidor tuvo un problema. Probá de nuevo en unos minutos.';
  return err.message || fallback;
}
