import { expect, test } from '@playwright/test';

test.describe('Smoke E2E', () => {
  test('la web carga y muestra la API en línea', async ({ page }) => {
    await page.goto('/ui-kit');

    await expect(
      page.getByRole('heading', { level: 1, name: 'Gym Tonic', exact: true }),
    ).toBeVisible();
    await expect(page.getByText(/API en línea/i)).toBeVisible();
  });

  test('la API conecta a PostgreSQL, autentica al admin y lista usuarios del seed', async ({
    request,
  }) => {
    const ready = await request.get('http://localhost:4000/api/health/ready');
    expect(ready.ok()).toBe(true);
    await expect(ready.json()).resolves.toEqual({ status: 'ok', db: 'up' });

    const login = await request.post('http://localhost:4000/api/auth/login', {
      data: {
        email: 'admin@gymtonic.local',
        password: 'Gymtonic123',
      },
    });
    expect(login.ok()).toBe(true);
    const { accessToken } = (await login.json()) as { accessToken: string };
    expect(accessToken).toBeTruthy();

    const users = await request.get('http://localhost:4000/api/admin/users', {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    expect(users.ok()).toBe(true);
    const body = (await users.json()) as { total: number; items: unknown[] };
    expect(body.total).toBeGreaterThanOrEqual(8);
  });
});
