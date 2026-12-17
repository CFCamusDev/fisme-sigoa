import { test, expect } from './support/test';
import { expectNoContrastViolations } from './support/contrast';
import { loginAsTestUser } from './support/seed-user';

interface TourCase {
  readonly name: string;
  readonly roles: string[];
  /** Título del primer paso del tour del perfil. */
  readonly welcome: string;
  /** Pantalla que el perfil NO debe recibir como paso del tour. */
  readonly absentStep: string;
  /** Título de un paso que el perfil sí recibe después de la bienvenida. */
  readonly nextStep: string | RegExp;
}

const CASES: readonly TourCase[] = [
  {
    name: 'administrator',
    roles: ['ADMINISTRATOR'],
    welcome: 'Tu rol: dejar todo listo',
    absentStep: 'Comité de Calidad vigente',
    nextStep: 'Registra el semestre',
  },
  {
    name: 'president',
    roles: ['COMMITTEE_PRESIDENT'],
    welcome: 'Tu rol: conducir los procesos',
    absentStep: 'Registra el semestre',
    nextStep: 'Comité de Calidad vigente',
  },
  {
    name: 'member',
    roles: ['COMMITTEE_MEMBER'],
    welcome: 'Tu rol: preparar',
    absentStep: 'Registra el semestre',
    nextStep: 'Constituyentes',
  },
  {
    name: 'director',
    roles: ['PROGRAM_DIRECTOR'],
    welcome: 'Tu rol: seguir el avance',
    absentStep: 'Registra el semestre',
    nextStep: /^(Panel de seguimiento|Logro de cada AG|Planes de mejora|Documentos)$/,
  },
  {
    name: 'teacher',
    roles: ['TEACHER'],
    welcome: 'Tu rol: medir en tus cursos',
    absentStep: 'Registra el semestre',
    nextStep: 'Mis cursos',
  },
];

test.describe('Role tour and first steps (HU-095)', () => {
  test.setTimeout(20_000);

  for (const tourCase of CASES) {
    test(`${tourCase.name} sees the tour of the profile and the first steps panel`, async ({
      page,
    }) => {
      // El contexto desactiva el tour en los demás specs; aquí se quiere el comportamiento real.
      await page.addInitScript(() => window.localStorage.removeItem('sigoa.onboarding.skip'));
      await loginAsTestUser(page, { roles: tourCase.roles });

      const welcome = page.getByRole('dialog', { name: tourCase.welcome });
      await expect(welcome).toBeVisible();
      await expectNoContrastViolations(page, {
        screen: `Tour de ${tourCase.name}`,
        include: '.sigoa-tour',
      });

      const next = welcome.getByRole('button', { name: 'Siguiente' });
      await next.click();
      await expect(page.getByRole('dialog', { name: tourCase.nextStep })).toBeVisible();
      await expect(page.getByRole('dialog', { name: tourCase.absentStep })).toHaveCount(0);

      await page.getByRole('button', { name: 'Saltar recorrido' }).click();
      await expect(page.getByRole('dialog', { name: tourCase.nextStep })).toHaveCount(0);

      await expect(page.getByRole('heading', { name: 'Primeros pasos' })).toBeVisible();
      await expectNoContrastViolations(page, {
        screen: `Primeros pasos de ${tourCase.name}`,
        include: '[aria-labelledby="first-steps-heading"]',
      });
    });
  }
});
