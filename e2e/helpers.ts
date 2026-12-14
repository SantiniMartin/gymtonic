import { expect, type APIRequestContext, type Page } from '@playwright/test';

export const API = 'http://localhost:4000/api';
export const PASSWORD = process.env.SEED_DEFAULT_PASSWORD ?? 'Gymtonic123';
export const ADMIN_EMAIL = process.env.SEED_ADMIN_EMAIL ?? 'admin@gymtonic.local';

export async function login(page: Page, email: string) {
  await page.goto('/login');
  await page.getByLabel('Correo electrónico').fill(email);
  await page.getByLabel('Contraseña', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
  await expect(page).not.toHaveURL(/\/login/);
}

/** Pide la API como un usuario: inicia sesión y devuelve un cliente con su token. */
export async function apiAs(request: APIRequestContext, email: string) {
  const res = await request.post(`${API}/auth/login`, { data: { email, password: PASSWORD } });
  expect(res.ok(), `login de ${email}`).toBe(true);
  const { accessToken } = (await res.json()) as { accessToken: string };
  const headers = { Authorization: `Bearer ${accessToken}` };

  const call = async <T>(method: 'get' | 'post' | 'delete', path: string, data?: object) => {
    const response = await request[method](`${API}${path}`, { headers, ...(data && { data }) });
    expect(response.ok(), `${method.toUpperCase()} ${path} → ${response.status()}`).toBe(true);
    return (response.status() === 204 ? undefined : await response.json()) as T;
  };

  return {
    get: <T>(path: string) => call<T>('get', path),
    post: <T>(path: string, data: object) => call<T>('post', path, data),
    delete: (path: string) => call<void>('delete', path),
  };
}
