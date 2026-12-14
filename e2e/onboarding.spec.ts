import { expect, test, type APIRequestContext } from '@playwright/test';

const API = 'http://localhost:4000/api';
const ADMIN_EMAIL = process.env.SEED_ADMIN_EMAIL ?? 'admin@gymtonic.local';
const PASSWORD = process.env.SEED_DEFAULT_PASSWORD ?? 'Gymtonic123';

/**
 * El alta cambia el estado del socio de forma permanente, así que cada corrida crea un socio
 * propio por la API de admin (sin tocar a `nuevo.alumno` del seed) y lo elimina al terminar.
 */
test.describe('Onboarding del socio', () => {
  const email = `e2e.onboarding.${Date.now()}@gymtonic.local`;
  let adminToken = '';
  let memberId = '';

  async function adminLogin(request: APIRequestContext) {
    const res = await request.post(`${API}/auth/login`, {
      data: { email: ADMIN_EMAIL, password: PASSWORD },
    });
    expect(res.ok()).toBe(true);
    return ((await res.json()) as { accessToken: string }).accessToken;
  }

  test.beforeAll(async ({ request }) => {
    adminToken = await adminLogin(request);
    const res = await request.post(`${API}/admin/users`, {
      headers: { Authorization: `Bearer ${adminToken}` },
      data: {
        email,
        password: PASSWORD,
        firstName: 'Lucía',
        lastName: 'Onboarding',
        role: 'MEMBER',
      },
    });
    expect(res.status()).toBe(201);
    memberId = ((await res.json()) as { id: string }).id;
  });

  test.afterAll(async ({ request }) => {
    if (!memberId) return;
    await request.delete(`${API}/admin/users/${memberId}`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
  });

  test('completa el alta y accede al portal del socio', async ({ page }) => {
    await page.goto('/login');
    await page.getByLabel('Correo electrónico').fill(email);
    await page.getByLabel('Contraseña', { exact: true }).fill(PASSWORD);
    await page.getByRole('button', { name: 'Iniciar sesión' }).click();

    await expect(page).toHaveURL(/\/onboarding$/);
    await expect(
      page.getByRole('heading', { level: 1, name: '¡Bienvenido a GYM TONIC, Lucía!' }),
    ).toBeVisible();

    // No se puede navegar al portal ni finalizar sin completar el alta.
    await page.goto('/member');
    await expect(page).toHaveURL(/\/onboarding$/);
    const finish = page.getByRole('button', { name: /Finalizar alta/ });
    await expect(finish).toBeDisabled();

    // Una franja que se superpone con otra se rechaza en el modal.
    await page.getByRole('button', { name: /Agregar una franja horaria/ }).click();
    let dialog = page.getByRole('dialog');
    await dialog.getByRole('button', { name: 'Lun', exact: true }).click();
    await dialog.getByLabel('Hora de inicio').selectOption('18:00');
    await dialog.getByLabel('Hora de fin').selectOption('19:30');
    await dialog.getByRole('button', { name: 'Guardar horario' }).click();
    await expect(dialog).toBeHidden();

    await page.getByRole('button', { name: /Agregar otra franja horaria/ }).click();
    dialog = page.getByRole('dialog');
    // El diálogo propone el primer día libre: se vuelve al lunes, que ya tiene una franja.
    await dialog.getByRole('button', { name: 'Lun', exact: true }).click();
    await dialog.getByLabel('Hora de inicio').selectOption('19:00');
    await dialog.getByLabel('Hora de fin').selectOption('20:00');
    await expect(dialog.getByText(/se superpone/i)).toBeVisible();
    await dialog.getByRole('button', { name: 'Cancelar' }).click();

    // Con una franja cargada aparecen los entrenadores con su compatibilidad y uno queda elegido.
    await expect(page.getByText(/% compatible/).first()).toBeVisible();
    await expect(page.getByRole('radio', { checked: true })).toHaveCount(1);
    await page.getByLabel(/Fecha de nacimiento/).fill('2000-05-14');
    await expect(finish).toBeEnabled();

    await finish.click();
    await expect(page).toHaveURL(/\/member$/);
    await expect(page.getByRole('heading', { level: 1, name: /A darlo todo/ })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Mi pase de ingreso' })).toBeVisible();
    await expect(page.getByRole('img', { name: 'Código QR de ingreso' })).toBeVisible();

    // Ya no vuelve al onboarding, ni siquiera entrando a mano.
    await page.goto('/onboarding');
    await expect(page).toHaveURL(/\/member$/);
  });
});
