import { test, expect } from './support/test';
import { expectNoContrastViolations } from './support/contrast';
import { loginAsTestUser } from './support/seed-user';
import { getWorkerSeeder } from './support/seeder';

const PDF_BYTES = Buffer.from('%PDF-1.4\n% acta firmada de prueba\n%%EOF\n', 'utf-8');

test.describe('Firmar acta con PDF (HU-045, T-045-12)', () => {
  test.setTimeout(45_000);

  test('president generates, sends to review and signs the minutes with a PDF', async ({
    page,
  }) => {
    const { sessionId } = await getWorkerSeeder().seedMinutesSession();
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

    const [reviewResponse] = await Promise.all([
      page.waitForResponse(
        (res) => res.url().endsWith('/review') && res.request().method() === 'POST',
      ),
      page.getByRole('button', { name: 'Enviar a revisión' }).click(),
    ]);
    expect(reviewResponse.status()).toBe(200);

    await page
      .getByLabel('PDF del acta firmada')
      .setInputFiles({ name: 'acta-firmada.pdf', mimeType: 'application/pdf', buffer: PDF_BYTES });
    await page.getByRole('button', { name: 'Firmar acta' }).click();

    const dialog = page.getByRole('dialog', { name: 'Confirmar la firma del acta' });
    await expect(dialog).toBeVisible();
    const [signResponse] = await Promise.all([
      page.waitForResponse(
        (res) => res.url().includes('/sign') && res.request().method() === 'POST',
      ),
      dialog.getByRole('button', { name: 'Confirmar firma' }).click(),
    ]);
    expect(signResponse.status()).toBe(201);

    await expect(page.getByRole('heading', { name: 'Acta firmada' })).toBeVisible();
    await expect(page.getByText(/^[0-9a-f]{64}$/)).toBeVisible();

    await page.reload();
    await expect(page.getByRole('heading', { name: 'Acta firmada' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Firmar acta' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Enviar a revisión' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Devolver a Borrador' })).toHaveCount(0);
    await expect(page.getByLabel('PDF del acta firmada')).toHaveCount(0);

    await expectNoContrastViolations(page, { screen: 'Acta firmada (escritorio)' });
    expect(pageErrors).toEqual([]);
  });
});
