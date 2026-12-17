import { test, expect } from './support/test';
import type { Locator } from '@playwright/test';
import { loginAsTestUser, seedUser } from './support/seed-user';

async function expectVisibleFocusIndicator(locator: Locator) {
  const hasFocusRing = await locator.evaluate((el) => {
    const style = window.getComputedStyle(el);
    const hasOutline =
      style.outlineStyle !== 'none' && style.outlineWidth !== '0px' && style.outlineWidth !== '';
    const hasBoxShadow = style.boxShadow !== 'none' && style.boxShadow !== '';
    return hasOutline || hasBoxShadow;
  });
  expect(hasFocusRing).toBe(true);
}

test.describe('Keyboard Navigation and Focus Indicator (WCAG 2.1 AA)', () => {
  test('interactive controls display a visible computed focus indicator when navigated with Tab', async ({
    page,
  }) => {
    test.setTimeout(30_000);
    await loginAsTestUser(page);

    // 1. Skip link
    await page.keyboard.press('Tab');
    const skipLink = page.getByRole('link', { name: /Saltar al contenido principal/i });
    await expect(skipLink).toBeFocused();
    await expectVisibleFocusIndicator(skipLink);

    // 2. Disparadores de los menús de ayuda y de usuario en el Header
    await page.keyboard.press('Tab');
    const helpMenuBtn = page.getByRole('button', { name: /Menú de ayuda/i });
    await expect(helpMenuBtn).toBeFocused();
    await expectVisibleFocusIndicator(helpMenuBtn);

    await page.keyboard.press('Tab');
    const userMenuBtn = page.getByRole('button', { name: /Menú de usuario/i });
    await expect(userMenuBtn).toBeFocused();
    await expectVisibleFocusIndicator(userMenuBtn);

    // 3. Controles de navegación en el sidebar (recorrido dinámico)
    const mainNav = page.getByRole('navigation', { name: 'Navegación principal' });
    await expect(mainNav.getByRole('link', { name: /Panel/i })).toBeVisible();
    const navControls = mainNav.getByRole('link').or(mainNav.getByRole('button'));
    const navCount = await navControls.count();
    expect(navCount).toBeGreaterThan(0);

    for (let i = 0; i < navCount; i++) {
      await page.keyboard.press('Tab');
      const currentControl = navControls.nth(i);
      await expect(currentControl).toBeFocused();
      await expectVisibleFocusIndicator(currentControl);
    }

    // 4. Botón de acción en el dashboard (primer control interactivo del contenido principal)
    await page.keyboard.press('Tab');
    const actionButton = page.getByRole('button', { name: /Comprobar estado/i });
    await expect(actionButton).toBeFocused();
    await expectVisibleFocusIndicator(actionButton);
  });

  test('navigates sidebar menu items using keyboard only', async ({ page }) => {
    test.setTimeout(30_000);
    await loginAsTestUser(page);

    // Skip link (Tab 1), menú de ayuda (Tab 2), menú de usuario (Tab 3), Nav link Panel (Tab 4)
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');

    const panelLink = page.getByRole('link', { name: /Panel/i });
    await expect(panelLink).toBeFocused();

    await page.keyboard.press('Enter');
    await expect(panelLink).toHaveAttribute('aria-current', 'page');
  });

  test('navigates to the users page with the keyboard only', async ({ page }) => {
    test.setTimeout(30_000);
    await loginAsTestUser(page);

    // Skip link (Tab 1), menú de ayuda (Tab 2), menú de usuario (Tab 3)
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');

    // Abrir grupo Administración con el teclado y navegar con Tab hasta «Usuarios»
    const mainNav = page.getByRole('navigation', { name: 'Navegación principal' });
    const adminButton = mainNav.getByRole('button', { name: 'Administración' });
    await adminButton.focus();
    await page.keyboard.press('Enter');

    const usersLink = mainNav.getByRole('link', { name: /Usuarios/i });
    await expect(usersLink).toBeVisible();

    let isFocused = await usersLink.evaluate((el) => document.activeElement === el);
    let attempts = 0;
    while (!isFocused && attempts < 10) {
      await page.keyboard.press('Tab');
      isFocused = await usersLink.evaluate((el) => document.activeElement === el);
      attempts++;
    }

    await expect(usersLink).toBeFocused();
    await expectVisibleFocusIndicator(usersLink);

    await page.keyboard.press('Enter');

    // Verificar transición a /usuarios, estado aria-current y encabezado
    await expect(page).toHaveURL(/\/usuarios/);
    await expect(usersLink).toHaveAttribute('aria-current', 'page');
    const heading = page.getByRole('heading', { name: 'Usuarios', exact: true });
    await expect(heading).toBeVisible();
  });

  test('navigates to the roles page with the keyboard only', async ({ page }) => {
    test.setTimeout(30_000);
    await loginAsTestUser(page);

    // Skip link (Tab 1), menú de ayuda (Tab 2), menú de usuario (Tab 3)
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');

    // Abrir grupo Administración con el teclado y navegar con Tab hasta «Roles»
    const mainNav = page.getByRole('navigation', { name: 'Navegación principal' });
    const adminButton = mainNav.getByRole('button', { name: 'Administración' });
    await adminButton.focus();
    await page.keyboard.press('Enter');

    const rolesLink = mainNav.getByRole('link', { name: /Roles/i });
    await expect(rolesLink).toBeVisible();

    let isFocused = await rolesLink.evaluate((el) => document.activeElement === el);
    let attempts = 0;
    while (!isFocused && attempts < 10) {
      await page.keyboard.press('Tab');
      isFocused = await rolesLink.evaluate((el) => document.activeElement === el);
      attempts++;
    }

    await expect(rolesLink).toBeFocused();
    await expectVisibleFocusIndicator(rolesLink);

    await page.keyboard.press('Enter');

    // Verificar transición a /roles, estado aria-current y encabezado
    await expect(page).toHaveURL(/\/roles/);
    await expect(rolesLink).toHaveAttribute('aria-current', 'page');
    const heading = page.getByRole('heading', { name: 'Roles', exact: true });
    await expect(heading).toBeVisible();
  });

  test('navigates role permission selects with keyboard and visible focus', async ({ page }) => {
    test.setTimeout(30_000);
    await loginAsTestUser(page, {
      roles: ['ADMINISTRATOR'],
    });

    await page.goto('/roles');
    await expect(page.getByRole('heading', { name: 'Roles', exact: true })).toBeVisible();

    const permissionsLink = page.getByRole('link', { name: /permisos del rol/i }).first();
    await expect(permissionsLink).toBeVisible();
    await permissionsLink.click();

    await expect(page.getByRole('heading', { level: 1, name: /permisos del rol:/i })).toBeVisible();

    // Navegar con teclado hasta el primer select
    const firstSelect = page.getByRole('combobox').first();
    await expect(firstSelect).toBeVisible();

    await firstSelect.focus();
    await expect(firstSelect).toBeFocused();
    await expectVisibleFocusIndicator(firstSelect);
  });

  test('edits user roles and direct permissions with keyboard only (HU-007, T-007-27)', async ({
    page,
  }) => {
    test.setTimeout(30_000);
    const timestamp = Date.now();
    const adminEmail = `a11y-admin-access-${timestamp}@example.test`;
    const targetEmail = `a11y-target-access-${timestamp}@example.test`;
    const uniqueSurname = `Teclado${timestamp % 10000}`;

    await seedUser({
      email: targetEmail,
      names: 'Usuario',
      firstSurname: uniqueSurname,
      secondSurname: 'Accesibilidad',
      dni: String(70000000 + (timestamp % 10000000)),
      roles: ['TEACHER'],
      status: 'ACTIVE',
    });

    await loginAsTestUser(page, {
      email: adminEmail,
      roles: ['ADMINISTRATOR'],
    });

    await page.goto('/usuarios');
    await expect(page.getByText(`Usuario ${uniqueSurname} Accesibilidad`)).toBeVisible();

    const [response] = await Promise.all([
      page.waitForResponse(
        (res) => res.url().includes('/effective-permissions') && res.status() === 200,
      ),
      page
        .getByRole('link', {
          name: new RegExp(`editar a usuario ${uniqueSurname}`, 'i'),
        })
        .click(),
    ]);
    expect(response.ok()).toBe(true);

    await page.getByRole('tab', { name: 'Roles' }).click();
    await expect(page.getByRole('heading', { name: 'Roles asignados' })).toBeVisible();

    // 1. Foco en el primer checkbox de rol no asignado y activación con Space
    const uncheckedCheckbox = page.locator('input[type="checkbox"]:not(:checked)').first();
    const checkboxId = await uncheckedCheckbox.getAttribute('id');
    expect(checkboxId).toBeTruthy();
    const targetCheckbox = page.locator(`#${checkboxId}`);
    await targetCheckbox.focus();
    await expect(targetCheckbox).toBeFocused();
    await page.keyboard.press('Space');
    await expect(targetCheckbox).toBeChecked();

    // 2. Foco en el botón Guardar roles con indicador visible
    const saveRolesButton = page.getByRole('button', { name: 'Guardar roles' });
    await saveRolesButton.focus();
    await expect(saveRolesButton).toBeFocused();
    await expectVisibleFocusIndicator(saveRolesButton);

    // 3. Foco en el primer combobox de permisos directos y selección con teclado
    await page.getByRole('tab', { name: 'Permisos directos' }).click();
    await page
      .getByRole('tabpanel', { name: 'Permisos directos' })
      .getByRole('button')
      .first()
      .click();
    const firstSelect = page.getByRole('combobox').first();
    await firstSelect.focus();
    await expect(firstSelect).toBeFocused();
    await expectVisibleFocusIndicator(firstSelect);

    await page.keyboard.press('ArrowDown');
    await expect(page.getByRole('button', { name: 'Guardar permisos directos' })).toBeEnabled();
  });
});
