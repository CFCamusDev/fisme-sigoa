import { test, expect } from './support/test';
import { expectNoContrastViolations } from './support/contrast';
import { loginAsTestUser } from './support/seed-user';
import { seedSurveySession } from './support/survey-data';

test.describe('Constructor de encuestas (HU-034, T-034-35)', () => {
  test.setTimeout(30_000);

  test('member builds a survey with review and measurement sections', async ({ page }) => {
    const { sessionId } = await seedSurveySession();
    await loginAsTestUser(page, { roles: ['ADMINISTRATOR'] });

    await page.goto(`/sesiones/${sessionId}/encuestas`);

    const createButton = page.getByRole('button', { name: 'Crear encuesta' }).first();
    await expect(createButton).toBeVisible();
    await createButton.click();

    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Título de la encuesta').fill('Encuesta empleadores E2E');

    const [createResponse] = await Promise.all([
      page.waitForResponse(
        (res) =>
          res.url().includes(`/sessions/${sessionId}/surveys`) && res.request().method() === 'POST',
      ),
      dialog.getByRole('button', { name: 'Crear encuesta' }).click(),
    ]);
    expect(createResponse.status()).toBe(201);

    await expect(page.getByRole('heading', { name: 'Encuesta empleadores E2E' })).toBeVisible();
    await expect(page.getByText('Nombres y apellidos')).toBeVisible();
    await expect(page.getByText('OEP1')).toBeVisible();
    await expect(page.getByText('AG-C01')).toBeVisible();

    const agSection = page
      .locator('section')
      .filter({ has: page.getByRole('heading', { name: /Medición indirecta AG 2026/i }) });
    const firstAgEditButton = agSection.getByRole('button', { name: /^Editar pregunta:/i }).first();
    await firstAgEditButton.click();

    const editorDialog = page.getByRole('dialog', { name: 'Editar pregunta' });
    await expect(editorDialog.getByText(/Enunciado oficial del catálogo/i)).toBeVisible();

    const updatedText = 'Pregunta AG adaptada para empleadores E2E';
    await editorDialog.getByLabel('Texto de la pregunta').fill(updatedText);

    const scaleSelect = editorDialog.getByLabel('Escala de respuesta');
    const secondOptionValue = await scaleSelect.locator('option').nth(1).getAttribute('value');
    if (secondOptionValue) {
      await scaleSelect.selectOption(secondOptionValue);
    }

    const [patchResponse] = await Promise.all([
      page.waitForResponse(
        (res) => res.url().includes('/survey-questions/') && res.request().method() === 'PATCH',
      ),
      editorDialog.getByRole('button', { name: 'Guardar' }).click(),
    ]);
    expect(patchResponse.status()).toBe(200);

    await expect(page.getByText(updatedText)).toBeVisible();
    await expect(agSection.getByText(/Enunciado oficial \(no editable\):/i).first()).toBeVisible();

    const [reorderResponse] = await Promise.all([
      page.waitForResponse(
        (res) =>
          res.url().includes('/surveys/') &&
          res.url().endsWith('/order') &&
          res.request().method() === 'PUT',
      ),
      page.getByRole('button', { name: /Bajar sección Medición anual OE 2026/i }).click(),
    ]);
    expect(reorderResponse.status()).toBe(200);

    await expectNoContrastViolations(page, { screen: 'Constructor de encuestas' });

    await page.getByRole('tab', { name: 'Vista previa' }).click();
    await expect(page.getByText(/Vista previa de solo lectura/i)).toBeVisible();
    await expect(page.getByText(updatedText)).toBeVisible();

    await expectNoContrastViolations(page, { screen: 'Vista previa de encuesta' });
  });
});
