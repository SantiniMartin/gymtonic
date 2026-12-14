import { expect, test } from '@playwright/test';
import { ADMIN_EMAIL, apiAs, login, PASSWORD } from './helpers';

const TRAINER_EMAIL = 'laura.gomez@gymtonic.local';

/** Cada corrida crea su propio socio y su rutina: marcar un ejercicio queda en su historial. */
test.describe('Rutina del socio', () => {
  const email = `e2e.rutina.${Date.now()}@gymtonic.local`;
  let memberId = '';

  test.beforeAll(async ({ request }) => {
    const admin = await apiAs(request, ADMIN_EMAIL);
    const trainers = await admin.get<{ items: { id: string; email: string }[] }>(
      '/admin/users?role=TRAINER&pageSize=50',
    );
    const trainerId = trainers.items.find((t) => t.email === TRAINER_EMAIL)!.id;

    memberId = (
      await admin.post<{ id: string }>('/admin/users', {
        email,
        password: PASSWORD,
        firstName: 'Rocío',
        lastName: 'Rutina',
        role: 'MEMBER',
      })
    ).id;

    const member = await apiAs(request, email);
    await member.post('/me/onboarding', {
      trainerId,
      schedules: [{ dayOfWeek: 1, startTime: '08:00', endTime: '09:00' }],
    });

    // Con la fecha local, como la manda el armador de rutinas de la web.
    const today = new Date();
    const startDate = [today.getFullYear(), today.getMonth() + 1, today.getDate()]
      .map((n) => String(n).padStart(2, '0'))
      .join('-');
    const trainer = await apiAs(request, TRAINER_EMAIL);
    await trainer.post('/trainer/routines', {
      memberId,
      name: 'Rutina E2E',
      startDate,
      days: [
        {
          order: 1,
          title: 'Empuje',
          exercises: [{ exerciseExternalId: 'EIeI8Vf', order: 1, sets: 3, reps: '10' }],
        },
      ],
    });
  });

  test.afterAll(async ({ request }) => {
    if (!memberId) return;
    const admin = await apiAs(request, ADMIN_EMAIL);
    await admin.delete(`/admin/users/${memberId}`);
  });

  test('ve su rutina, marca un ejercicio y lo encuentra en el historial', async ({ page }) => {
    await login(page, email);
    await expect(page).toHaveURL(/\/member$/);
    await page.goto('/member/routines');

    const progress = page.getByTestId('day-progress');
    await expect(progress).toHaveText('0 de 1 ejercicios completados');

    const saved = page.waitForResponse(
      (res) => res.url().endsWith('/me/routines/checks') && res.request().method() === 'POST',
    );
    await page.getByRole('checkbox', { name: 'Marcar Press de banca con barra' }).click();
    expect((await saved).status()).toBe(201);
    await expect(progress).toHaveText('1 de 1 ejercicios completados');

    // Después de recargar sigue marcado: quedó guardado en la base.
    await page.reload();
    await expect(progress).toHaveText('1 de 1 ejercicios completados');

    await page.getByRole('button', { name: /Historial \(1\)/ }).click();
    const history = page.getByRole('dialog');
    await expect(history.getByText('Historial de entrenamientos')).toBeVisible();
    await expect(history.getByText(/Empuje/).first()).toBeVisible();
  });
});
