import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { ADMIN_EMAIL, apiAs, login } from './helpers';

/** Socios del seed, uno por estado de morosidad. */
const UP_TO_DATE = 'juan.perez@gymtonic.local';
const ONE_DEBT = 'martin.diaz@gymtonic.local';
const BLOCKED = 'carla.fernandez@gymtonic.local';

async function qrToken(request: APIRequestContext, email: string) {
  const member = await apiAs(request, email);
  return (await member.get<{ token: string }>('/me/qr')).token;
}

async function scan(page: Page, token: string) {
  await page.getByLabel('Token del QR').fill(token);
  await page.getByRole('button', { name: 'Validar token' }).click();
  return page.getByRole('region', { name: 'Resultado del ingreso' });
}

test.describe('Recepción', () => {
  // En serie: el segundo test cambia la deuda de la socia bloqueada que valida el primero.
  test.describe.configure({ mode: 'serial' });

  test('valida los pases según la morosidad', async ({ page, request }) => {
    await login(page, ADMIN_EMAIL);
    await page.goto('/admin/access');

    const allowed = await scan(page, await qrToken(request, UP_TO_DATE));
    await expect(allowed.getByText(/ALLOWED ·/)).toBeVisible();

    const warned = await scan(page, await qrToken(request, ONE_DEBT));
    await expect(warned.getByText(/WARNED ·/)).toBeVisible();

    const denied = await scan(page, await qrToken(request, BLOCKED));
    await expect(denied.getByText(/DENIED ·/)).toBeVisible();
  });

  test('cobra en caja a un socio bloqueado y le devuelve el acceso', async ({ page, request }) => {
    await login(page, ADMIN_EMAIL);
    await page.goto('/admin/access');

    const denied = await scan(page, await qrToken(request, BLOCKED));
    await denied.getByRole('link', { name: /Ir a cobrar cuota y desbloquear QR/ }).click();
    await expect(page).toHaveURL(/\/admin\/payments\?memberId=/);
    const memberId = new URL(page.url()).searchParams.get('memberId')!;

    await page.getByRole('button', { name: 'Registrar pago manual y desbloquear QR' }).click();

    try {
      await expect(page.getByText(/Pago de .* registrado para Carla/).first()).toBeVisible();

      await page.goto('/admin/access');
      const unlocked = await scan(page, await qrToken(request, BLOCKED));
      await expect(unlocked.getByText(/WARNED ·/)).toBeVisible();
    } finally {
      // Se reintegra el cobro para que la socia vuelva a estar bloqueada en la próxima corrida.
      const admin = await apiAs(request, ADMIN_EMAIL);
      const account = await admin.get<{
        payments: { id: string; status: string; createdAt: string }[];
      }>(`/admin/members/${memberId}/account`);
      const last = account.payments
        .filter((p) => p.status === 'APPROVED')
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0]!;
      await admin.post(`/admin/payments/${last.id}/refund`, { reason: 'Limpieza de test E2E' });
    }
  });
});
