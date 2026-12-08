import { expect, test } from './support/test';
import { expectNoContrastViolations } from './support/contrast';
import {
  E2E_CHECKLIST_EXAMPLE_TITLE,
  E2E_RUBRIC_CRITERIA,
  E2E_RUBRIC_LEVELS,
} from './support/instrument-data';
import { loginAsTestUser } from './support/seed-user';
import { getWorkerSeeder } from './support/seeder';

test.describe('Instrument builder (HU-055, T-055-32)', () => {
  test.setTimeout(20_000);

  test('teacher builds a five-criteria rubric and a checklist copied from the example', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        errors.push(`console.error: ${msg.text()}`);
      }
    });

    const { email } = await loginAsTestUser(page, { roles: ['TEACHER'] });
    const seeded = await getWorkerSeeder().seedInstrumentCourse({ teacherEmail: email });
    const suffix = Date.now();
    const rubricTitle = `Rúbrica E2E ${suffix}`;
    const checklistTitle = `Lista E2E ${suffix}`;

    await page.goto(`/cursos-semestre/${seeded.offeringId}/instrumentos`);
    await expect(page.getByRole('heading', { name: /Instrumentos de/i })).toBeVisible();

    // 1. Crear rúbrica de 5 criterios con niveles 4–0 → puntaje máximo 20 (CA1)
    await page.getByRole('button', { name: 'Crear instrumento' }).click();
    await page.getByLabel('Título').fill(rubricTitle);

    const createResponse = page.waitForResponse(
      (res) => res.url().includes('/instruments') && res.request().method() === 'POST',
    );
    await page.getByRole('button', { name: 'Crear instrumento' }).last().click();
    const createdRes = await createResponse;
    expect(createdRes.status()).toBe(201);

    await expect(page.getByRole('heading', { name: rubricTitle })).toBeVisible();

    // La escala arranca con 3 niveles; agregamos 2 más para llegar a 5 (4, 3, 2, 1, 0)
    await page.getByRole('button', { name: 'Agregar nivel' }).click();
    await page.getByRole('button', { name: 'Agregar nivel' }).click();

    for (let i = 0; i < E2E_RUBRIC_LEVELS.length; i++) {
      const level = E2E_RUBRIC_LEVELS[i]!;
      await page.locator(`#scale-label-${i}`).fill(level.label);
      await page.locator(`#scale-score-${i}`).fill(level.score);
    }

    for (let c = 0; c < E2E_RUBRIC_CRITERIA.length; c++) {
      await page.getByRole('button', { name: 'Agregar criterio' }).click();
      await page.locator(`#criterion-desc-${c}`).fill(E2E_RUBRIC_CRITERIA[c]!);
      for (let l = 0; l < E2E_RUBRIC_LEVELS.length; l++) {
        await page.locator(`#criterion-${c}-desc-${l}`).fill(`Nivel ${l + 1} criterio ${c + 1}`);
      }
    }

    const saveResponse = page.waitForResponse(
      (res) => res.url().includes('/criteria') && res.request().method() === 'PUT',
    );
    await page.getByRole('button', { name: 'Guardar criterios' }).click();
    const savedRes = await saveResponse;
    expect(savedRes.status()).toBe(200);

    await expect(page.getByTestId('instrument-max-score')).toHaveText('20');
    await expectNoContrastViolations(page, 'constructor de rúbrica');

    // 2. Volver a la pantalla del curso, abrir el selector de ejemplos y copiar la lista de cotejo (CA2, CA3)
    await page.getByRole('link', { name: 'Volver a instrumentos' }).click();
    await expect(page.getByText(rubricTitle)).toBeVisible();

    await page.getByRole('button', { name: 'Usar un ejemplo' }).click();
    await expect(page.getByText(E2E_CHECKLIST_EXAMPLE_TITLE)).toBeVisible();
    await expectNoContrastViolations(page, 'lista de instrumentos y selector de ejemplos');

    await page.getByLabel(E2E_CHECKLIST_EXAMPLE_TITLE).click();
    await page.getByLabel('Título de la copia (opcional)').fill(checklistTitle);

    const copyResponse = page.waitForResponse(
      (res) => res.url().includes('/copy') && res.request().method() === 'POST',
    );
    await page.getByRole('button', { name: 'Copiar' }).click();
    const copiedRes = await copyResponse;
    expect(copiedRes.status()).toBe(201);

    await expect(page.getByRole('heading', { name: checklistTitle })).toBeVisible();
    await expect(page.getByTestId('instrument-max-score')).toHaveText('20');
    await expect(page.getByLabel(/puntaje máximo/i)).toHaveCount(0);
    await expectNoContrastViolations(page, 'constructor de lista de cotejo');

    expect(errors).toEqual([]);
  });
});
