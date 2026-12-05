import { expectNoContrastViolations } from './support/contrast';
import { loginAsTestUser } from './support/seed-user';
import { getWorkerSeeder } from './support/seeder';
import { expect, test } from './support/test';

test.describe('Encuesta por enlace de sesión como institución (HU-091, T-091-18)', () => {
  test.setTimeout(20_000);
  test.use({ viewport: { width: 360, height: 740 } });

  test('counts three institutions in participation and results', async ({ page, request }) => {
    const pageErrors: Error[] = [];
    page.on('pageerror', (err) => pageErrors.push(err));

    const seeded = await getWorkerSeeder().seedPublicSurvey({ institutions: true });
    const apiUrl = process.env['E2E_API_URL'];
    if (!apiUrl) {
      throw new Error('Falta E2E_API_URL en el worker E2E.');
    }

    const [getRes] = await Promise.all([
      page.waitForResponse(
        (res) =>
          res.url().includes(`/public/session-surveys/${seeded.sessionLinkToken}`) &&
          res.request().method() === 'GET',
      ),
      page.goto(`/encuesta/sesion/${seeded.sessionLinkToken}`),
    ]);
    expect(getRes.status()).toBe(200);

    const surveyPayload = (await getRes.json()) as {
      sections: Array<{
        kind: string;
        questions: Array<{
          id: string;
          type: string;
          scale: { levels: Array<{ id: string }> } | null;
        }>;
      }>;
    };
    const oeQuestion = surveyPayload.sections
      .flatMap((section) => section.questions)
      .find((q) => q.type === 'OE');
    const levelId = oeQuestion?.scale?.levels[0]?.id;
    expect(oeQuestion?.id).toBeTruthy();
    expect(levelId).toBeTruthy();

    await expect(
      page.getByText('Ingresa el DNI de tu representante legal registrado'),
    ).toBeVisible();

    const hasNoHorizontalOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
    );
    expect(hasNoHorizontalOverflow).toBe(true);
    await expectNoContrastViolations(page, { context: 'session-link-institution-360' });

    await page.getByLabel(/Nombres y apellidos/i).fill('Elena Mendoza');
    await page.getByLabel(/DNI/i).fill(seeded.listedDni);
    await page.getByLabel(/Cargo o condición/i).fill('Gerente de TI');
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

    for (const [name, dni] of [
      ['Jorge Salazar', seeded.secondListedDni],
      ['Rosa Huamán', seeded.thirdListedDni],
    ] as const) {
      const apiRes = await request.post(
        `${apiUrl}/public/session-surveys/${seeded.sessionLinkToken}/responses`,
        {
          data: {
            declarationAccepted: true,
            respondent: {
              fullName: name,
              dni,
              position: 'Representante legal',
            },
            answers: [{ questionId: oeQuestion!.id, scaleLevelId: levelId! }],
          },
        },
      );
      expect(apiRes.status()).toBe(201);
    }

    await loginAsTestUser(page, {
      email: `e2e-inst-survey-${Date.now()}@example.test`,
      roles: ['COMMITTEE_MEMBER'],
    });
    await page.goto(`/sesiones/${seeded.sessionId}/encuestas`);

    await page.getByRole('tab', { name: 'Participación' }).click();
    await expect(page.getByText('Avance de participación')).toBeVisible();
    await expect(page.getByText('3', { exact: true }).first()).toBeVisible();

    await page.getByRole('tab', { name: 'Resultados' }).click();
    await expect(page.getByText('3 respondientes')).toBeVisible();
    await expect(page.getByText('Mínimo alcanzado (3)')).toBeVisible();

    expect(pageErrors).toEqual([]);
  });
});
