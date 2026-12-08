import { expect, test } from './support/test';
import { expectNoContrastViolations } from './support/contrast';
import { loginAsTestUser } from './support/seed-user';
import { getWorkerSeeder } from './support/seeder';

test.describe('Measurement registration (HU-058, T-058-31)', () => {
  test.setTimeout(20_000);

  test('teacher initiates measurement, grades one student, marks another not evaluated and keeps progress after reload', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
    page.on('console', (msg) => {
      if (msg.type() === 'error' && !msg.text().includes('404 (Not Found)')) {
        errors.push(`console.error: ${msg.text()}`);
      }
    });

    const { email } = await loginAsTestUser(page, { roles: ['TEACHER'] });
    const seeded = await getWorkerSeeder().seedMeasurementCourse({ teacherEmail: email });

    await page.goto(`/cursos-semestre/${seeded.offeringId}/instrumentos`);
    await expect(page.getByText(seeded.instrumentTitle)).toBeVisible();

    const row = page.getByRole('row', { name: new RegExp(seeded.instrumentTitle) });
    await row.getByRole('link', { name: 'Registrar medición' }).click();

    await expect(page.getByText('El registro de este instrumento aún no se inició')).toBeVisible();

    const startResponse = page.waitForResponse(
      (res) =>
        res.url().includes(`/course-offerings/${seeded.offeringId}/measurements`) &&
        res.request().method() === 'POST',
    );
    await page.getByRole('button', { name: 'Iniciar registro' }).click();
    expect((await startResponse).status()).toBe(201);

    await expect(page.getByText(seeded.studentOneName).first()).toBeVisible();
    await expect(page.getByText(seeded.studentTwoName).first()).toBeVisible();

    // 1. Calificar al primer estudiante y guardar
    const studentOneSelect = page.getByRole('combobox', {
      name: `Criterio 1 de ${seeded.studentOneName}`,
    });
    await studentOneSelect.selectOption(seeded.achievedLevelId);

    const saveResponse = page.waitForResponse(
      (res) => res.url().includes('/measurements/') && res.request().method() === 'PUT',
    );
    const studentOneRow = page.getByRole('row', { name: new RegExp(seeded.studentOneName) });
    await studentOneRow.getByRole('button', { name: 'Guardar' }).click();
    expect((await saveResponse).status()).toBe(200);

    await expect(studentOneRow.getByText('20.00/20')).toBeVisible();
    await expect(studentOneRow.getByText('Logrado', { exact: true })).toBeVisible();

    // 2. Marcar al segundo estudiante como No evaluado
    const studentTwoRow = page.getByRole('row', { name: new RegExp(seeded.studentTwoName) });
    await studentTwoRow.getByRole('button', { name: 'No evaluado' }).click();
    await expect(page.getByRole('dialog')).toBeVisible();

    await expectNoContrastViolations(page, 'measurement-not-evaluated-dialog');

    const notEvalResponse = page.waitForResponse(
      (res) => res.url().includes('/not-evaluated') && res.request().method() === 'POST',
    );
    await page.getByRole('button', { name: 'Confirmar no evaluado' }).click();
    expect((await notEvalResponse).status()).toBe(200);

    await expect(studentTwoRow.getByText('No entregó')).toBeVisible();
    await expectNoContrastViolations(page, 'measurement-grid');

    // 3. Recargar y comprobar que se conserva lo avanzado (CA4)
    const reloadGet = page.waitForResponse(
      (res) => res.url().includes('/measurement') && res.request().method() === 'GET',
    );
    await page.reload();
    expect((await reloadGet).status()).toBe(200);

    await expect(
      page.getByRole('row', { name: new RegExp(seeded.studentOneName) }).getByText('20.00/20'),
    ).toBeVisible();
    await expect(
      page.getByRole('row', { name: new RegExp(seeded.studentTwoName) }).getByText('No entregó'),
    ).toBeVisible();

    expect(errors).toEqual([]);
  });
});
