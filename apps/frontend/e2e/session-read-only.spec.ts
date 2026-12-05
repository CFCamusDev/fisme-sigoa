import { test, expect } from './support/test';
import { expectNoContrastViolations } from './support/contrast';
import { loginAsTestUser } from './support/seed-user';
import { getWorkerSeeder } from './support/seeder';

const COMMITTEE_NOTICE = /No hay un Comité de Calidad vigente en la fecha de la sesión/i;

test.describe('Sesión en solo lectura y aviso del Comité (HU-092)', () => {
  test.setTimeout(45_000);

  test('director reviews the session in read only mode with survey and minutes status', async ({
    page,
  }) => {
    await getWorkerSeeder().seedMinutesSession();
    const pageErrors: string[] = [];
    page.on('pageerror', (error) => pageErrors.push(error.message));
    await loginAsTestUser(page, { roles: ['PROGRAM_DIRECTOR'] });

    await page.goto('/sesiones');

    const row = page.getByRole('row').filter({ hasText: '10/12/2026' });
    await expect(row).toBeVisible();
    await expect(row.getByRole('button', { name: 'Encuesta: Cerrada' })).toBeVisible();
    await expect(row.getByRole('button', { name: 'Acta: Sin acta' })).toBeVisible();

    await expect(page.getByRole('button', { name: /nueva sesión/i })).toHaveCount(0);
    await expect(row.getByRole('button', { name: 'Editar' })).toHaveCount(0);

    await row.getByRole('button', { name: 'Asistentes' }).click();
    const panel = page.getByRole('dialog');
    await expect(panel.getByRole('button', { name: 'Cerrar' }).first()).toBeVisible();
    await expect(panel.getByRole('button', { name: 'Guardar asistentes' })).toHaveCount(0);
    await panel.getByRole('button', { name: 'Cerrar' }).first().click();
    await expect(panel).toHaveCount(0);

    await row.getByRole('button', { name: 'Evidencias' }).click();
    await expect(page.getByRole('button', { name: 'Subir evidencia' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /^Eliminar evidencia/ })).toHaveCount(0);

    await expectNoContrastViolations(page, { screen: 'Sesiones en solo lectura (escritorio)' });
    expect(pageErrors).toEqual([]);
  });

  test('president sees the committee notice and a disabled submit button without a committee', async ({
    page,
  }) => {
    const { sessionId } = await getWorkerSeeder().seedMinutesSession({ withCommittee: false });
    const pageErrors: string[] = [];
    page.on('pageerror', (error) => pageErrors.push(error.message));
    await loginAsTestUser(page, { roles: ['COMMITTEE_PRESIDENT'] });

    await page.goto(`/sesiones/${sessionId}/acta`);
    const [generateResponse] = await Promise.all([
      page.waitForResponse(
        (res) =>
          res.url().includes(`/sessions/${sessionId}/minutes`) && res.request().method() === 'POST',
      ),
      page.getByRole('button', { name: 'Generar acta' }).click(),
    ]);
    expect(generateResponse.status()).toBe(201);

    await expect(page.getByText(COMMITTEE_NOTICE)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Enviar a revisión' })).toBeDisabled();
    await expect(page.getByRole('link', { name: 'Ir a Comité de Calidad' })).toHaveAttribute(
      'href',
      '/comite-calidad',
    );

    await page.reload();
    await expect(page.getByText(COMMITTEE_NOTICE)).toBeVisible();

    await expectNoContrastViolations(page, { screen: 'Acta sin Comité vigente (escritorio)' });
    expect(pageErrors).toEqual([]);
  });

  test('president can submit the draft when a committee is in force', async ({ page }) => {
    const { sessionId } = await getWorkerSeeder().seedMinutesSession();
    await loginAsTestUser(page, { roles: ['COMMITTEE_PRESIDENT'] });

    await page.goto(`/sesiones/${sessionId}/acta`);
    await Promise.all([
      page.waitForResponse(
        (res) =>
          res.url().includes(`/sessions/${sessionId}/minutes`) && res.request().method() === 'POST',
      ),
      page.getByRole('button', { name: 'Generar acta' }).click(),
    ]);

    await expect(page.getByRole('button', { name: 'Enviar a revisión' })).toBeEnabled();
    await expect(page.getByText(COMMITTEE_NOTICE)).toHaveCount(0);
  });
});
