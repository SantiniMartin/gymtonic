import { expect, test, type Page } from '@playwright/test';

/** Usuarios del seed (`apps/api/prisma/seed.ts`), todos con la misma contraseña de desarrollo. */
const PASSWORD = process.env.SEED_DEFAULT_PASSWORD ?? 'Gymtonic123';
const USERS = {
  admin: process.env.SEED_ADMIN_EMAIL ?? 'admin@gymtonic.local',
  trainer: 'laura.gomez@gymtonic.local',
  member: 'juan.perez@gymtonic.local',
  pendingMember: 'nuevo.alumno@gymtonic.local',
};

async function login(page: Page, email: string, password = PASSWORD) {
  await page.goto('/login');
  await page.getByLabel('Correo electrónico').fill(email);
  await page.getByLabel('Contraseña', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
}

test.describe('Autenticación y redirección por rol', () => {
  test('la raíz sin sesión lleva al login', async ({ page }) => {
    await page.goto('/');
    await expect(page).toHaveURL(/\/login$/);
    await expect(
      page.getByRole('heading', { level: 1, name: 'Volvé a tu mejor versión.' }),
    ).toBeVisible();
  });

  test('credenciales incorrectas muestran un error', async ({ page }) => {
    await login(page, USERS.admin, 'incorrecta-123');
    await expect(page.getByText('El correo o la contraseña no son correctos.')).toBeVisible();
    await expect(page).toHaveURL(/\/login/);
  });

  test('el administrador entra a /admin y la sesión sobrevive a una recarga', async ({ page }) => {
    await login(page, USERS.admin);
    await expect(page).toHaveURL(/\/admin$/);
    await expect(
      page.getByRole('heading', { level: 1, name: 'Rendimiento del gimnasio' }),
    ).toBeVisible();

    await page.reload();
    await expect(page).toHaveURL(/\/admin$/);
    await expect(
      page.getByRole('heading', { level: 1, name: 'Rendimiento del gimnasio' }),
    ).toBeVisible();
  });

  test('el entrenador entra a /trainer', async ({ page }) => {
    await login(page, USERS.trainer);
    await expect(page).toHaveURL(/\/trainer$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Mis alumnos' })).toBeVisible();
  });

  test('el socio entra a /member y no puede ver rutas de otro rol', async ({ page }) => {
    await login(page, USERS.member);
    await expect(page).toHaveURL(/\/member$/);
    await expect(page.getByRole('heading', { level: 1, name: /A darlo todo/ })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Mi pase de ingreso' })).toBeVisible();

    await page.goto('/admin/users');
    await expect(page).toHaveURL(/\/member$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Usuarios y roles' })).toHaveCount(0);
  });

  test('el socio con el alta pendiente va al onboarding', async ({ page }) => {
    await login(page, USERS.pendingMember);
    await expect(page).toHaveURL(/\/onboarding$/);

    await page.goto('/member');
    await expect(page).toHaveURL(/\/onboarding$/);
  });

  test('cerrar sesión vuelve al login y protege las rutas privadas', async ({ page }) => {
    await login(page, USERS.admin);
    await expect(page).toHaveURL(/\/admin$/);

    await page.getByRole('button', { name: 'Cerrar sesión' }).click();
    await expect(page).toHaveURL(/\/login/);

    await page.goto('/admin');
    await expect(page).toHaveURL(/\/login\?next=%2Fadmin$/);
  });
});
