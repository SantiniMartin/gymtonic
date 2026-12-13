import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  api,
  ApiError,
  describeApiError,
  getAccessToken,
  onSessionChange,
  refreshSession,
  setAccessToken,
  type AuthUser,
} from '@/lib/api';

const USER: AuthUser = {
  id: 'u1',
  email: 'juan.perez@gymtonic.local',
  firstName: 'Juan',
  lastName: 'Pérez',
  fullName: 'Juan Pérez',
  phone: null,
  role: 'MEMBER',
  onboardingCompleted: true,
};

function jsonResponse(status: number, body: unknown): Response {
  return new Response(body === null ? null : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
  setAccessToken(null);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function calledPaths(): string[] {
  return fetchMock.mock.calls.map(([url]) => String(url));
}

describe('api()', () => {
  it('envía el Bearer, serializa JSON y usa el proxy /api', async () => {
    setAccessToken('tok-1');
    fetchMock.mockResolvedValueOnce(jsonResponse(200, { ok: true }));

    await expect(api('/members/me', { method: 'POST', json: { a: 1 } })).resolves.toEqual({
      ok: true,
    });

    const [url, init] = fetchMock.mock.calls[0]!;
    const headers = new Headers(init?.headers);
    expect(url).toBe('/api/members/me');
    expect(headers.get('Authorization')).toBe('Bearer tok-1');
    expect(headers.get('Content-Type')).toBe('application/json');
    expect(init?.body).toBe('{"a":1}');
    expect(init?.credentials).toBe('include');
  });

  it('normaliza el formato de error de la API', async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse(400, {
        error: { code: 'VALIDATION_ERROR', message: 'Datos inválidos', details: ['x'] },
      }),
    );

    const err = await api('/auth/forgot-password', { auth: false }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({ status: 400, code: 'VALIDATION_ERROR', details: ['x'] });
  });

  it('ante un 401 refresca una vez y reintenta con el token nuevo', async () => {
    setAccessToken('vencido');
    fetchMock
      .mockResolvedValueOnce(jsonResponse(401, { error: { code: 'UNAUTHORIZED', message: 'x' } }))
      .mockResolvedValueOnce(jsonResponse(200, { accessToken: 'nuevo', user: USER }))
      .mockResolvedValueOnce(jsonResponse(200, { data: 1 }));
    const listener = vi.fn();
    const off = onSessionChange(listener);

    await expect(api('/me/routines')).resolves.toEqual({ data: 1 });

    expect(calledPaths()).toEqual(['/api/me/routines', '/api/auth/refresh', '/api/me/routines']);
    expect(new Headers(fetchMock.mock.calls[2]![1]?.headers).get('Authorization')).toBe(
      'Bearer nuevo',
    );
    expect(listener).toHaveBeenCalledWith(USER);
    off();
  });

  it('si el refresh falla, avisa que la sesión terminó y propaga el 401 original', async () => {
    setAccessToken('vencido');
    fetchMock
      .mockResolvedValueOnce(
        jsonResponse(401, { error: { code: 'UNAUTHORIZED', message: 'orig' } }),
      )
      .mockResolvedValueOnce(jsonResponse(401, { error: { code: 'UNAUTHORIZED', message: 'x' } }));
    const listener = vi.fn();
    const off = onSessionChange(listener);

    await expect(api('/me/routines')).rejects.toMatchObject({ status: 401, message: 'orig' });
    expect(listener).toHaveBeenCalledWith(null);
    expect(getAccessToken()).toBeNull();
    off();
  });

  it('no intenta refrescar ante un 401 del login', async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse(401, { error: { code: 'UNAUTHORIZED', message: 'Credenciales inválidas' } }),
    );

    await expect(
      api('/auth/login', { method: 'POST', auth: false, json: {} }),
    ).rejects.toMatchObject({ status: 401 });
    expect(calledPaths()).toEqual(['/api/auth/login']);
  });

  it('convierte un fallo de red en NETWORK_ERROR', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    const err = await api('/health').catch((e: unknown) => e);
    expect(err).toMatchObject({ status: 0, code: 'NETWORK_ERROR' });
    expect(describeApiError(err)).toMatch(/conectar/);
  });
});

describe('refreshSession()', () => {
  it('agrupa refresh simultáneos en una sola petición (el backend revoca si se reutiliza)', async () => {
    let resolve!: (r: Response) => void;
    fetchMock.mockReturnValueOnce(new Promise<Response>((r) => (resolve = r)));

    const first = refreshSession();
    const second = refreshSession();
    resolve(jsonResponse(200, { accessToken: 'a1', user: USER }));

    await expect(Promise.all([first, second])).resolves.toHaveLength(2);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(getAccessToken()).toBe('a1');
  });

  it('no borra un token de un login que ocurrió mientras el refresh estaba en curso', async () => {
    let resolve!: (r: Response) => void;
    fetchMock.mockReturnValueOnce(new Promise<Response>((r) => (resolve = r)));

    const pending = refreshSession();
    setAccessToken('del-login');
    resolve(jsonResponse(401, { error: { code: 'UNAUTHORIZED', message: 'x' } }));

    await expect(pending).rejects.toBeInstanceOf(ApiError);
    expect(getAccessToken()).toBe('del-login');
  });
});
