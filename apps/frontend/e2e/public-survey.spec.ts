import { expectNoContrastViolations } from './support/contrast';
import { getWorkerSeeder } from './support/seeder';
import { expect, test } from './support/test';

test.describe('Encuesta pública sin cuenta (HU-038, T-038-32)', () => {
  test.use({ viewport: { width: 360, height: 740 } });

  test('completes the survey at 360px without horizontal scroll', async ({ page }) => {
    const pageErrors: Error[] = [];
    page.on('pageerror', (err) => pageErrors.push(err));

    const seeded = await getWorkerSeeder().seedPublicSurvey();

    const [getRes] = await Promise.all([
      page.waitForResponse(
        (res) =>
          res.url().includes(`/public/surveys/${seeded.invitationToken}`) &&
          res.request().method() === 'GET',
      ),
      page.goto(`/encuesta/${seeded.invitationToken}`),
    ]);
    expect(getRes.status()).toBe(200);

    await expect(page.getByRole('heading', { name: 'Encuesta pública E2E 2026' })).toBeVisible();
    await expect(page.locator('body')).not.toContainText(seeded.invitationToken);

    const hasNoHorizontalOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
    );
    expect(hasNoHorizontalOverflow).toBe(true);

    await expectNoContrastViolations(page, { context: 'public-survey-form-360' });

    await page.getByRole('radio').first().check();
    await page.getByRole('checkbox', { name: /Acepto participar voluntariamente/i }).check();

    const [postRes] = await Promise.all([
      page.waitForResponse(
        (res) =>
          res.url().includes(`/public/surveys/${seeded.invitationToken}/responses`) &&
          res.request().method() === 'POST',
      ),
      page.getByRole('button', { name: 'Enviar respuesta' }).click(),
    ]);
    expect(postRes.status()).toBe(201);

    await expect(
      page.getByRole('heading', { name: 'Gracias, registramos tu respuesta' }),
    ).toBeVisible();
    await expectNoContrastViolations(page, { context: 'public-survey-success-360' });

    await page.reload();
    await expect(page.getByText('Ya registramos tu respuesta')).toBeVisible();
    expect(pageErrors).toEqual([]);
  });

  test('rejects a dni outside the Annex 3 list on the session link', async ({ page }) => {
    const pageErrors: Error[] = [];
    page.on('pageerror', (err) => pageErrors.push(err));

    const seeded = await getWorkerSeeder().seedPublicSurvey();

    await page.goto(`/encuesta/sesion/${seeded.sessionLinkToken}`);
    await expect(page.getByLabel(/DNI/i)).toBeVisible();

    await page.getByLabel(/Nombres y apellidos/i).fill('Persona Externa');
    await page.getByLabel(/DNI/i).fill(seeded.unlistedDni);
    await page.getByLabel(/Cargo o condición/i).fill('Invitado');
    await page.getByRole('radio').first().check();
    await page.getByRole('checkbox', { name: /Acepto participar voluntariamente/i }).check();

    const [postRes] = await Promise.all([
      page.waitForResponse(
        (res) =>
          res.url().includes(`/public/session-surveys/${seeded.sessionLinkToken}/responses`) &&
          res.request().method() === 'POST',
      ),
      page.getByRole('button', { name: 'Enviar respuesta' }).click(),
    ]);
    expect(postRes.status()).toBe(403);

    await expect(page.getByRole('alert')).toContainText(
      'No es posible registrar tu respuesta con estos datos.',
    );
    await expectNoContrastViolations(page, { context: 'public-survey-403-360' });
    expect(pageErrors).toEqual([]);
  });

  test('rejects duplicate responses across both channels', async ({ page }) => {
    const pageErrors: Error[] = [];
    page.on('pageerror', (err) => pageErrors.push(err));

    const seeded = await getWorkerSeeder().seedPublicSurvey();

    await page.goto(`/encuesta/sesion/${seeded.sessionLinkToken}`);
    await expect(page.getByLabel(/DNI/i)).toBeVisible();

    await page.getByLabel(/Nombres y apellidos/i).fill('Jorge Salazar');
    await page.getByLabel(/DNI/i).fill(seeded.secondListedDni);
    await page.getByLabel(/Cargo o condición/i).fill('Arquitecto');
    await page.getByRole('radio').first().check();
    await page.getByRole('checkbox', { name: /Acepto participar voluntariamente/i }).check();

    const [postRes] = await Promise.all([
      page.waitForResponse(
        (res) =>
          res.url().includes(`/public/session-surveys/${seeded.sessionLinkToken}/responses`) &&
          res.request().method() === 'POST',
      ),
      page.getByRole('button', { name: 'Enviar respuesta' }).click(),
    ]);
    expect(postRes.status()).toBe(201);
    await expect(
      page.getByRole('heading', { name: 'Gracias, registramos tu respuesta' }),
    ).toBeVisible();

    const [dupGetRes] = await Promise.all([
      page.waitForResponse(
        (res) =>
          res.url().includes(`/public/surveys/${seeded.invitationTokenSecond}`) &&
          res.request().method() === 'GET',
      ),
      page.goto(`/encuesta/${seeded.invitationTokenSecond}`),
    ]);
    expect(dupGetRes.status()).toBe(409);
    await expect(page.getByText('Ya registramos tu respuesta')).toBeVisible();
    expect(pageErrors).toEqual([]);
  });
});
