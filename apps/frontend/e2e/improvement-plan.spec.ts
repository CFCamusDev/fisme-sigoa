import { expect, test } from './support/test';
import { expectNoContrastViolations } from './support/contrast';
import { loginAsTestUser } from './support/seed-user';
import { getWorkerSeeder } from './support/seeder';

const PDF_BYTES = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n');

test.describe('HU-065 — Plan de mejora E2E', () => {
  test.setTimeout(90_000);

  test('president creates a plan, sends it to approval and sees it approved', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => {
      if (message.type() === 'error') {
        errors.push(message.text());
      }
    });

    const seeder = getWorkerSeeder();
    const seeded = await seeder.seedImprovementActions();
    const resolutionNumber = `RD-PM-${Date.now().toString().slice(-5)}/2027`;

    await loginAsTestUser(page, {
      email: `e2e-improvement-plan-${Date.now()}@example.test`,
      roles: ['COMMITTEE_PRESIDENT', 'DEAN'],
    });

    // 1. Abrir /planes-mejora y crear el plan 2027 con las acciones sembradas (CA1)
    await Promise.all([
      page.waitForResponse(
        (res) =>
          res.url().includes('/improvement-plans') &&
          res.request().method() === 'GET' &&
          res.status() === 200,
      ),
      page.goto('/planes-mejora'),
    ]);
    await expect(page.getByRole('heading', { level: 1, name: 'Plan de mejora' })).toBeVisible();
    await expectNoContrastViolations(page, { screen: 'Planes de mejora' });

    await page.getByRole('button', { name: /Crear plan/i }).click();
    const createForm = page.getByRole('form', { name: 'Crear plan de mejora' });
    await createForm.getByLabel('Año del plan').fill('2027');
    for (const code of seeded.actionCodes) {
      const checkbox = createForm.getByRole('checkbox', { name: new RegExp(code) });
      await expect(checkbox).toBeVisible();
      await checkbox.check();
    }

    const [createRes] = await Promise.all([
      page.waitForResponse(
        (res) =>
          res.url().endsWith('/improvement-plans') &&
          res.request().method() === 'POST' &&
          res.status() === 201,
      ),
      createForm.getByRole('button', { name: 'Crear plan' }).click(),
    ]);
    const createdPlan = (await createRes.json()) as { id: string };
    await page.waitForURL(new RegExp(`/planes-mejora/${createdPlan.id}`));
    await expect(
      page.getByRole('heading', { level: 1, name: 'Plan de mejora 2027' }),
    ).toBeVisible();
    await expect(page.getByText('Borrador')).toBeVisible();
    await expectNoContrastViolations(page, { screen: 'Detalle del plan de mejora' });

    // 2. Registrar la resolución de tipo Plan de mejora en /resoluciones
    await Promise.all([
      page.waitForResponse(
        (res) =>
          res.url().includes('/resolutions') &&
          res.request().method() === 'GET' &&
          res.status() === 200,
      ),
      page.goto('/resoluciones'),
    ]);
    await page.getByRole('button', { name: 'Registrar resolución' }).click();
    const registerResForm = page.getByRole('form', { name: 'Registrar resolución' });
    await registerResForm.getByLabel('Tipo').selectOption('IMPROVEMENT_PLAN');
    await registerResForm.getByLabel('Número de resolución').fill(resolutionNumber);
    await registerResForm.getByLabel('Fecha de la resolución').fill('2027-04-02');
    await Promise.all([
      page.waitForResponse(
        (res) =>
          res.url().endsWith('/resolutions') &&
          res.request().method() === 'POST' &&
          res.status() === 201,
      ),
      registerResForm.getByRole('button', { name: 'Registrar resolución' }).click(),
    ]);
    await expect(
      page.getByText(new RegExp(`Se registró la resolución ${resolutionNumber}`)),
    ).toBeVisible();

    // 3. Volver al plan y enviarlo a aprobación
    await Promise.all([
      page.waitForResponse(
        (res) =>
          res.url().includes(`/improvement-plans/${createdPlan.id}`) &&
          res.request().method() === 'GET' &&
          res.status() === 200,
      ),
      page.goto(`/planes-mejora/${createdPlan.id}`),
    ]);
    const submitForm = page.getByRole('form', { name: 'Enviar plan a aprobación' });
    const resSelect = submitForm.getByLabel('Resolución de Plan de mejora');
    await expect(resSelect.locator('option', { hasText: resolutionNumber })).toBeAttached();
    const optionValue = await resSelect
      .locator('option', { hasText: resolutionNumber })
      .getAttribute('value');
    await resSelect.selectOption(optionValue ?? '');

    await Promise.all([
      page.waitForResponse(
        (res) =>
          res.url().endsWith(`/improvement-plans/${createdPlan.id}/approval`) &&
          res.request().method() === 'POST' &&
          res.status() === 200,
      ),
      submitForm.getByRole('button', { name: 'Enviar a aprobación' }).click(),
    ]);
    await expect(page.getByText('En aprobación')).toBeVisible();

    // 4. Aprobar la resolución con su PDF firmado en /resoluciones (CA2)
    await Promise.all([
      page.waitForResponse(
        (res) =>
          res.url().includes('/resolutions') &&
          res.request().method() === 'GET' &&
          res.status() === 200,
      ),
      page.goto('/resoluciones'),
    ]);
    await page.getByRole('button', { name: `Aprobar resolución ${resolutionNumber}` }).click();
    const approveForm = page.getByRole('form', { name: `Aprobar resolución ${resolutionNumber}` });
    await approveForm.getByLabel(/PDF firmado/i).setInputFiles({
      name: 'resolucion-plan.pdf',
      mimeType: 'application/pdf',
      buffer: PDF_BYTES,
    });
    const [approveRes] = await Promise.all([
      page.waitForResponse(
        (res) => res.url().includes('/approve') && res.request().method() === 'POST',
        { timeout: 30_000 },
      ),
      approveForm.getByRole('button', { name: 'Aprobar resolución' }).click(),
    ]);
    expect(approveRes.status()).toBe(200);

    // 5. Verificar el plan y sus acciones Aprobados (CA2)
    await Promise.all([
      page.waitForResponse(
        (res) =>
          res.url().includes(`/improvement-plans/${createdPlan.id}`) &&
          res.request().method() === 'GET' &&
          res.status() === 200,
      ),
      page.goto(`/planes-mejora/${createdPlan.id}`),
    ]);
    await expect(page.getByText('Aprobado', { exact: true })).toBeVisible();
    await expect(page.getByText('Aprobada', { exact: true })).toHaveCount(2);
    expect(errors).toEqual([]);
  });
});
