import { act, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { useSidebarStore } from '@/stores/sidebar.store';
import { openAllNavGroups } from '@/test/nav-helpers';
import { renderWithProviders } from '@/test/render';
import { AppLayout } from './app-layout';

describe('AppLayout Component', () => {
  beforeEach(() => {
    openAllNavGroups();
  });
  it('renders skip-to-content accessible link pointing to #main-content', async () => {
    renderWithProviders(
      <AppLayout>
        <p>Contenido de prueba</p>
      </AppLayout>,
    );

    const skipLink = await screen.findByRole('link', { name: /Saltar al contenido principal/i });
    expect(skipLink).toBeInTheDocument();
    expect(skipLink).toHaveAttribute('href', '#main-content');
  });

  it('renders semantic landmarks header, nav, and main with id="main-content"', async () => {
    renderWithProviders(
      <AppLayout>
        <h1>Título principal</h1>
      </AppLayout>,
    );

    const header = await screen.findByRole('banner');
    expect(header).toBeInTheDocument();

    const nav = screen.getByRole('navigation', { name: /Navegación principal/i });
    expect(nav).toBeInTheDocument();

    const main = screen.getByRole('main');
    expect(main).toBeInTheDocument();
    expect(main).toHaveAttribute('id', 'main-content');
    expect(screen.getByText('Título principal')).toBeInTheDocument();
  });

  it('keeps the header above the fixed sidebar', async () => {
    renderWithProviders(
      <AppLayout>
        <p>Contenido</p>
      </AppLayout>,
    );

    const header = await screen.findByRole('banner');
    const aside = screen.getByLabelText('Barra lateral de navegación');
    const skipLink = screen.getByRole('link', { name: /Saltar al contenido principal/i });

    expect(header).toHaveClass('sticky', 'top-0', 'z-50');
    expect(aside).toHaveClass(
      'z-[45]',
      'lg:sticky',
      'lg:top-16',
      'lg:z-30',
      'lg:h-[calc(100dvh-4rem)]',
      'lg:self-start',
    );
    expect(skipLink).toHaveClass('focus:z-[60]');
  });

  it('keeps the version footer outside the scrolling nav', async () => {
    renderWithProviders(
      <AppLayout>
        <p>Contenido</p>
      </AppLayout>,
    );

    const nav = await screen.findByRole('navigation', { name: /Navegación principal/i });
    const aside = screen.getByLabelText('Barra lateral de navegación');

    expect(nav).toHaveClass('overflow-y-auto');
    expect(nav).not.toHaveTextContent(/Versión/i);
    expect(aside).toHaveTextContent(/Versión/i);
  });

  it('fills the viewport so an empty page does not scroll', async () => {
    const { container } = renderWithProviders(
      <AppLayout>
        <p data-testid="empty-content">Sin contenido</p>
      </AppLayout>,
    );

    const main = await screen.findByRole('main');
    const root = container.firstElementChild as HTMLElement;
    const inner = screen.getByTestId('empty-content').parentElement;

    expect(root).toHaveClass('min-h-dvh');
    expect(main).toHaveClass('min-h-[calc(100dvh-4rem)]');
    expect(inner).toHaveClass('mx-auto', 'w-full', 'max-w-[1280px]');
  });

  it('renders navigation item "Panel" linking to root', async () => {
    renderWithProviders(
      <AppLayout>
        <p>Dashboard</p>
      </AppLayout>,
    );

    const panelLink = await screen.findByRole('link', { name: /Panel/i });
    expect(panelLink).toBeInTheDocument();
    expect(panelLink).toHaveAttribute('href', '/');
  });

  it('renders navigation item "Usuarios" linking to /usuarios (T-003-16)', async () => {
    renderWithProviders(
      <AppLayout>
        <p>Dashboard</p>
      </AppLayout>,
    );

    const usersLink = await screen.findByRole('link', { name: /Usuarios/i });
    expect(usersLink).toBeInTheDocument();
    expect(usersLink).toHaveAttribute('href', '/usuarios');
  });

  it('renders navigation item "Roles" linking to /roles (HU-006, T-006-21)', async () => {
    renderWithProviders(
      <AppLayout>
        <p>Dashboard</p>
      </AppLayout>,
    );

    const rolesLink = await screen.findByRole('link', { name: /Roles/i });
    expect(rolesLink).toBeInTheDocument();
    expect(rolesLink).toHaveAttribute('href', '/roles');
  });

  it('renders navigation item "Programa" linking to /configuracion/programa (HU-009, T-009-12)', async () => {
    renderWithProviders(
      <AppLayout>
        <p>Dashboard</p>
      </AppLayout>,
    );

    const programLink = await screen.findByRole('link', { name: /Programa/i });
    expect(programLink).toBeInTheDocument();
    expect(programLink).toHaveAttribute('href', '/configuracion/programa');
  });

  it('renders navigation item "Semestres" linking to /configuracion/semestres (HU-010, T-010-11)', async () => {
    renderWithProviders(
      <AppLayout>
        <p>Dashboard</p>
      </AppLayout>,
    );

    const semestersLink = await screen.findByRole('link', { name: /Semestres/i });
    expect(semestersLink).toBeInTheDocument();
    expect(semestersLink).toHaveAttribute('href', '/configuracion/semestres');
  });

  it('renders navigation item "Parámetros" linking to /configuracion/parametros (HU-011, T-011-13)', async () => {
    renderWithProviders(
      <AppLayout>
        <p>Dashboard</p>
      </AppLayout>,
    );

    const parametersLink = await screen.findByRole('link', { name: /Parámetros/i });
    expect(parametersLink).toBeInTheDocument();
    expect(parametersLink).toHaveAttribute('href', '/configuracion/parametros');
  });

  it('renders navigation item "Escalas" linking to /configuracion/escalas (HU-012, T-012-17)', async () => {
    renderWithProviders(
      <AppLayout>
        <p>Dashboard</p>
      </AppLayout>,
    );

    const scalesLink = await screen.findByRole('link', { name: /Escalas/i });
    expect(scalesLink).toBeInTheDocument();
    expect(scalesLink).toHaveAttribute('href', '/configuracion/escalas');
  });

  it('renders navigation item "Catálogo" linking to /catalogo/versiones (HU-013, T-013-16)', async () => {
    renderWithProviders(
      <AppLayout>
        <p>Dashboard</p>
      </AppLayout>,
    );

    const catalogLink = await screen.findByRole('link', { name: /Catálogo/i });
    expect(catalogLink).toBeInTheDocument();
    expect(catalogLink).toHaveAttribute('href', '/catalogo/versiones');
  });

  it('renders navigation item "Resoluciones" linking to /resoluciones (HU-048, T-048-14)', async () => {
    renderWithProviders(
      <AppLayout>
        <p>Dashboard</p>
      </AppLayout>,
      { permissions: [{ code: 'resolucion.ver', scope: 'GLOBAL' }] },
    );

    const resolutionsLink = await screen.findByRole('link', { name: /Resoluciones/i });
    expect(resolutionsLink).toBeInTheDocument();
    expect(resolutionsLink).toHaveAttribute('href', '/resoluciones');
  });

  it('renders navigation item "Plantillas" linking to /plantillas (HU-018, T-018-19)', async () => {
    renderWithProviders(
      <AppLayout>
        <p>Dashboard</p>
      </AppLayout>,
      { permissions: [{ code: 'plantilla.ver', scope: 'GLOBAL' }] },
    );

    const templatesLink = await screen.findByRole('link', { name: /Plantillas/i });
    expect(templatesLink).toBeInTheDocument();
    expect(templatesLink).toHaveAttribute('href', '/plantillas');
  });

  it('hides the "Plantillas" item without the plantilla.ver permission (HU-018, T-018-19)', async () => {
    renderWithProviders(
      <AppLayout>
        <p>Dashboard</p>
      </AppLayout>,
      { permissions: [{ code: 'resolucion.ver', scope: 'GLOBAL' }] },
    );

    await screen.findByRole('link', { name: /Resoluciones/i });
    expect(screen.queryByRole('link', { name: /Plantillas/i })).not.toBeInTheDocument();
  });

  it('renders navigation item "Constituyentes" linking to /constituyentes (HU-021, T-021-17)', async () => {
    renderWithProviders(
      <AppLayout>
        <p>Dashboard</p>
      </AppLayout>,
      { permissions: [{ code: 'constituyente.ver', scope: 'GLOBAL' }] },
    );

    const stakeholdersLink = await screen.findByRole('link', { name: /Constituyentes/i });
    expect(stakeholdersLink).toBeInTheDocument();
    expect(stakeholdersLink).toHaveAttribute('href', '/constituyentes');
  });

  it('hides the "Constituyentes" item without the constituyente.ver permission (HU-021, T-021-17)', async () => {
    renderWithProviders(
      <AppLayout>
        <p>Dashboard</p>
      </AppLayout>,
      { permissions: [{ code: 'resolucion.ver', scope: 'GLOBAL' }] },
    );

    await screen.findByRole('link', { name: /Resoluciones/i });
    expect(screen.queryByRole('link', { name: /Constituyentes/i })).not.toBeInTheDocument();
  });

  it('renders navigation item "Listas Anexo 3" linking to /listas-constituyentes (HU-022, T-022-16)', async () => {
    renderWithProviders(
      <AppLayout>
        <p>Dashboard</p>
      </AppLayout>,
      { permissions: [{ code: 'constituyente.ver', scope: 'GLOBAL' }] },
    );

    const listsLink = await screen.findByRole('link', { name: /Listas Anexo 3/i });
    expect(listsLink).toBeInTheDocument();
    expect(listsLink).toHaveAttribute('href', '/listas-constituyentes');
  });

  it('hides the "Listas Anexo 3" item without the constituyente.ver permission (HU-022, T-022-16)', async () => {
    renderWithProviders(
      <AppLayout>
        <p>Dashboard</p>
      </AppLayout>,
      { permissions: [{ code: 'resolucion.ver', scope: 'GLOBAL' }] },
    );

    await screen.findByRole('link', { name: /Resoluciones/i });
    expect(screen.queryByRole('link', { name: /Listas Anexo 3/i })).not.toBeInTheDocument();
  });

  it('renders navigation item "Plan de mejora" with plan_mejora.ver and hides it without it (HU-065, T-065-12)', async () => {
    const first = renderWithProviders(
      <AppLayout>
        <p>Dashboard</p>
      </AppLayout>,
      { permissions: [{ code: 'plan_mejora.ver', scope: 'GLOBAL' }] },
    );

    const planLink = await screen.findByRole('link', { name: /Plan de mejora/i });
    expect(planLink).toHaveAttribute('href', '/planes-mejora');
    first.unmount();

    renderWithProviders(
      <AppLayout>
        <p>Dashboard</p>
      </AppLayout>,
      { permissions: [{ code: 'resolucion.ver', scope: 'GLOBAL' }] },
    );
    await screen.findByRole('link', { name: /Resoluciones/i });
    expect(screen.queryByRole('link', { name: /Plan de mejora/i })).not.toBeInTheDocument();
  });

  it('controls mobile sidebar visibility with accessible aria-expanded button', async () => {
    const user = userEvent.setup();

    renderWithProviders(
      <AppLayout>
        <p>Contenido</p>
      </AppLayout>,
    );

    const menuToggle = await screen.findByRole('button', { name: /Abrir menú de navegación/i });
    expect(menuToggle).toHaveAttribute('aria-expanded', 'false');
    expect(menuToggle).toHaveAttribute('aria-controls', 'app-sidebar');

    await user.click(menuToggle);

    expect(menuToggle).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('button', { name: /Cerrar menú de navegación/i })).toBeInTheDocument();

    await user.click(menuToggle);
    expect(menuToggle).toHaveAttribute('aria-expanded', 'false');
  });

  it('renders institutional logo in topbar and supports optional userMenu', async () => {
    renderWithProviders(
      <AppLayout userMenu={<button type="button">Menú Usuario</button>}>
        <p>Contenido</p>
      </AppLayout>,
    );

    const banner = await screen.findByRole('banner');
    expect(banner).toBeInTheDocument();

    const logoImg = screen.getByAltText(
      /Universidad Nacional Toribio Rodríguez de Mendoza de Amazonas/i,
    );
    expect(logoImg).toBeInTheDocument();
    expect(screen.getByText('Menú Usuario')).toBeInTheDocument();
  });

  it('marks the active navigation item with aria-current="page"', async () => {
    renderWithProviders(
      <AppLayout>
        <p>Contenido</p>
      </AppLayout>,
    );

    const activeLink = await screen.findByRole('link', { name: /Panel/i });
    expect(activeLink).toHaveAttribute('aria-current', 'page');
  });

  it('closes mobile sidebar when Escape key is pressed', async () => {
    const user = userEvent.setup();

    renderWithProviders(
      <AppLayout>
        <p>Contenido</p>
      </AppLayout>,
    );

    const menuToggle = await screen.findByRole('button', {
      name: /Abrir menú de navegación/i,
    });
    await user.click(menuToggle);
    expect(menuToggle).toHaveAttribute('aria-expanded', 'true');

    await user.keyboard('{Escape}');
    expect(menuToggle).toHaveAttribute('aria-expanded', 'false');
    expect(menuToggle).toHaveFocus();
  });

  it('fades the backdrop instead of mounting it', async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <AppLayout>
        <p>Contenido</p>
      </AppLayout>,
    );

    const backdrop = await screen.findByTestId('sidebar-backdrop');
    expect(backdrop).toHaveClass('opacity-0', 'pointer-events-none', 'motion-panel');
    expect(backdrop).toHaveAttribute('aria-hidden', 'true');

    const menuToggle = screen.getByRole('button', { name: /Abrir menú de navegación/i });
    await user.click(menuToggle);

    expect(backdrop).toHaveClass('opacity-100');
    expect(backdrop).not.toHaveClass('pointer-events-none');
  });

  it('closes with Escape, outside click and navigation returning focus to the toggle', async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <AppLayout>
        <p>Contenido</p>
      </AppLayout>,
    );

    const menuToggle = await screen.findByRole('button', { name: /Abrir menú de navegación/i });
    const backdrop = screen.getByTestId('sidebar-backdrop');

    // 1. Escape
    await user.click(menuToggle);
    expect(menuToggle).toHaveAttribute('aria-expanded', 'true');
    await user.keyboard('{Escape}');
    expect(menuToggle).toHaveAttribute('aria-expanded', 'false');
    expect(menuToggle).toHaveFocus();

    // 2. Clic fuera (backdrop)
    await user.click(menuToggle);
    expect(menuToggle).toHaveAttribute('aria-expanded', 'true');
    await user.click(backdrop);
    expect(menuToggle).toHaveAttribute('aria-expanded', 'false');
    expect(menuToggle).toHaveFocus();

    // 3. Navegación (clic en enlace)
    await user.click(menuToggle);
    expect(menuToggle).toHaveAttribute('aria-expanded', 'true');
    await user.click(screen.getByRole('link', { name: 'Panel' }));
    expect(menuToggle).toHaveAttribute('aria-expanded', 'false');
    expect(menuToggle).toHaveFocus();
  });

  it('follows accessible tab order: skip link first, then menu toggle, then nav items', async () => {
    const user = userEvent.setup();

    renderWithProviders(
      <AppLayout>
        <button type="button">Contenido acción</button>
      </AppLayout>,
    );

    // 1. Skip link
    await user.tab();
    const skipLink = screen.getByRole('link', { name: /Saltar al contenido principal/i });
    expect(skipLink).toHaveFocus();

    // 2. Menu toggle button
    await user.tab();
    const menuToggle = screen.getByRole('button', { name: /Abrir menú de navegación/i });
    expect(menuToggle).toHaveFocus();

    // 3. Primer enlace de navegación
    await user.tab();
    const firstNavLink = screen.getByRole('link', { name: /Panel/i });
    expect(firstNavLink).toHaveFocus();
  });

  it('moves focus to main#main-content when activating skip link with Enter key', async () => {
    const user = userEvent.setup();

    renderWithProviders(
      <AppLayout>
        <h1>Contenido Principal</h1>
      </AppLayout>,
    );

    await user.tab();
    const skipLink = screen.getByRole('link', { name: /Saltar al contenido principal/i });
    expect(skipLink).toHaveFocus();

    await user.keyboard('{Enter}');
    const main = screen.getByRole('main');
    expect(main).toHaveFocus();
  });

  it('renders the "Ejecuciones" link to /ejecuciones (HU-027, T-027-21)', async () => {
    renderWithProviders(
      <AppLayout>
        <p>Dashboard</p>
      </AppLayout>,
      { permissions: [{ code: 'ejecucion.ver', scope: 'GLOBAL' }] },
    );

    const executionsLink = await screen.findByRole('link', { name: /Ejecuciones/i });
    expect(executionsLink).toBeInTheDocument();
    expect(executionsLink).toHaveAttribute('href', '/ejecuciones');
  });

  it('hides the "Ejecuciones" link without ejecucion.ver (HU-027, T-027-21)', () => {
    renderWithProviders(
      <AppLayout>
        <p>Dashboard</p>
      </AppLayout>,
      { permissions: [{ code: 'catalogo.ver', scope: 'GLOBAL' }] },
    );

    expect(screen.queryByRole('link', { name: /Ejecuciones/i })).not.toBeInTheDocument();
  });

  it('renders the "Sesiones" link to /sesiones (HU-032, T-032-25)', async () => {
    renderWithProviders(
      <AppLayout>
        <p>Dashboard</p>
      </AppLayout>,
      { permissions: [{ code: 'sesion.ver', scope: 'GLOBAL' }] },
    );

    const sessionsLink = await screen.findByRole('link', { name: /Sesiones/i });
    expect(sessionsLink).toBeInTheDocument();
    expect(sessionsLink).toHaveAttribute('href', '/sesiones');
  });

  it('hides the "Sesiones" link without sesion.ver (HU-032, T-032-25)', () => {
    renderWithProviders(
      <AppLayout>
        <p>Dashboard</p>
      </AppLayout>,
      { permissions: [{ code: 'catalogo.ver', scope: 'GLOBAL' }] },
    );

    expect(screen.queryByRole('link', { name: /Sesiones/i })).not.toBeInTheDocument();
  });

  it('renders the "Comité de Calidad" link to /comite-calidad (HU-025, T-025-28)', async () => {
    renderWithProviders(
      <AppLayout>
        <p>Dashboard</p>
      </AppLayout>,
      { permissions: [{ code: 'comite.ver', scope: 'GLOBAL' }] },
    );

    const committeeLink = await screen.findByRole('link', { name: /Comité de Calidad/i });
    expect(committeeLink).toBeInTheDocument();
    expect(committeeLink).toHaveAttribute('href', '/comite-calidad');
  });

  it('hides the "Comité de Calidad" link without comite.ver (HU-025, T-025-28)', () => {
    renderWithProviders(
      <AppLayout>
        <p>Dashboard</p>
      </AppLayout>,
      { permissions: [{ code: 'catalogo.ver', scope: 'GLOBAL' }] },
    );

    expect(screen.queryByRole('link', { name: /Comité de Calidad/i })).not.toBeInTheDocument();
  });

  it('renders the "Anexos" link to /anexos with documento.descargar (HU-070, T-070-07)', async () => {
    renderWithProviders(
      <AppLayout>
        <p>Dashboard</p>
      </AppLayout>,
      { permissions: [{ code: 'documento.descargar', scope: 'GLOBAL' }] },
    );

    const annexesLink = await screen.findByRole('link', { name: /Anexos/i });
    expect(annexesLink).toBeInTheDocument();
    expect(annexesLink).toHaveAttribute('href', '/anexos');
  });

  it('hides the "Anexos" link without documento.descargar (HU-070, T-070-07)', () => {
    renderWithProviders(
      <AppLayout>
        <p>Dashboard</p>
      </AppLayout>,
      { permissions: [{ code: 'catalogo.ver', scope: 'GLOBAL' }] },
    );

    expect(screen.queryByRole('link', { name: /Anexos/i })).not.toBeInTheDocument();
  });

  it('renders the Planes de estudio link with academico.ver', async () => {
    renderWithProviders(
      <AppLayout>
        <p>Dashboard</p>
      </AppLayout>,
      { permissions: [{ code: 'academico.ver', scope: 'GLOBAL' }] },
    );

    const studyPlansLink = await screen.findByRole('link', { name: /Planes de estudio/i });
    expect(studyPlansLink).toBeInTheDocument();
    expect(studyPlansLink).toHaveAttribute('href', '/planes-estudio');
  });

  it('hides it without permission or with own scope only', async () => {
    const first = renderWithProviders(
      <AppLayout>
        <p>Dashboard</p>
      </AppLayout>,
      { permissions: [{ code: 'catalogo.ver', scope: 'GLOBAL' }] },
    );

    expect(screen.queryByRole('link', { name: /Planes de estudio/i })).not.toBeInTheDocument();
    first.unmount();

    renderWithProviders(
      <AppLayout>
        <p>Dashboard</p>
      </AppLayout>,
      { permissions: [{ code: 'academico.ver', scope: 'OWN' }] },
    );

    const myCoursesLink = await screen.findByRole('link', { name: /Mis cursos/i });
    expect(myCoursesLink).toHaveAttribute('href', '/mis-cursos');
    expect(screen.queryByRole('link', { name: /Planes de estudio/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Cursos del semestre/i })).not.toBeInTheDocument();
  });

  it('renders the Cursos del semestre and Mis cursos links with academico.ver GLOBAL', async () => {
    renderWithProviders(
      <AppLayout>
        <p>Dashboard</p>
      </AppLayout>,
      { permissions: [{ code: 'academico.ver', scope: 'GLOBAL' }] },
    );

    const offeringsLink = await screen.findByRole('link', { name: /Cursos del semestre/i });
    expect(offeringsLink).toBeInTheDocument();
    expect(offeringsLink).toHaveAttribute('href', '/cursos-semestre');
    expect(screen.getByRole('link', { name: /Mis cursos/i })).toHaveAttribute(
      'href',
      '/mis-cursos',
    );
    expect(
      screen.queryByRole('link', { name: /Instrumentos por aprobar/i }),
    ).not.toBeInTheDocument();
  });

  it('renders Instrumentos por aprobar only when instrumento.aprobar GLOBAL is granted', async () => {
    renderWithProviders(
      <AppLayout>
        <p>Dashboard</p>
      </AppLayout>,
      { permissions: [{ code: 'instrumento.aprobar', scope: 'GLOBAL' }] },
    );

    const pendingLink = await screen.findByRole('link', { name: /Instrumentos por aprobar/i });
    expect(pendingLink).toHaveAttribute('href', '/instrumentos-por-aprobar');
  });

  it('renders Mediciones por revisar only when medicion.revisar GLOBAL is granted', async () => {
    renderWithProviders(
      <AppLayout>
        <p>Dashboard</p>
      </AppLayout>,
      { permissions: [{ code: 'medicion.revisar', scope: 'GLOBAL' }] },
    );

    const reviewLink = await screen.findByRole('link', { name: /Mediciones por revisar/i });
    expect(reviewLink).toHaveAttribute('href', '/mediciones-por-revisar');
    expect(
      screen.queryByRole('link', { name: /Instrumentos por aprobar/i }),
    ).not.toBeInTheDocument();
  });

  it('hides Mediciones por revisar without medicion.revisar', async () => {
    renderWithProviders(
      <AppLayout>
        <p>Dashboard</p>
      </AppLayout>,
      { permissions: [{ code: 'instrumento.aprobar', scope: 'GLOBAL' }] },
    );

    await screen.findByRole('link', { name: /Instrumentos por aprobar/i });
    expect(screen.queryByRole('link', { name: /Mediciones por revisar/i })).not.toBeInTheDocument();
  });
});

describe('AppLayout results menu item (HU-061, T-061-21)', () => {
  beforeEach(() => {
    openAllNavGroups();
  });

  it('shows Resultados por AG only with resultado.ver GLOBAL', async () => {
    const view = renderWithProviders(
      <AppLayout>
        <p>Dashboard</p>
      </AppLayout>,
      { permissions: [{ code: 'resultado.ver', scope: 'GLOBAL' }] },
    );

    const link = await screen.findByRole('link', { name: /Resultados por AG/i });
    expect(link).toHaveAttribute('href', '/resultados');
    view.unmount();

    renderWithProviders(
      <AppLayout>
        <p>Dashboard</p>
      </AppLayout>,
      { permissions: [{ code: 'instrumento.aprobar', scope: 'GLOBAL' }] },
    );

    await screen.findByRole('link', { name: /Instrumentos por aprobar/i });
    expect(screen.queryByRole('link', { name: /Resultados por AG/i })).not.toBeInTheDocument();
  });
});

describe('AppLayout dashboard menu item (HU-069, T-069-09)', () => {
  beforeEach(() => {
    openAllNavGroups();
  });

  it.each(['GLOBAL', 'OWN'] as const)('shows Dashboard with reporte.ver %s', async (scope) => {
    renderWithProviders(
      <AppLayout>
        <p>Contenido</p>
      </AppLayout>,
      { permissions: [{ code: 'reporte.ver', scope }] },
    );

    const link = await screen.findByRole('link', { name: 'Dashboard' });
    expect(link).toHaveAttribute('href', '/dashboard');
  });

  it('hides Dashboard without reporte.ver', async () => {
    renderWithProviders(
      <AppLayout>
        <p>Contenido</p>
      </AppLayout>,
      { permissions: [{ code: 'instrumento.aprobar', scope: 'GLOBAL' }] },
    );

    await screen.findByRole('link', { name: /Instrumentos por aprobar/i });
    expect(screen.queryByRole('link', { name: 'Dashboard' })).not.toBeInTheDocument();
  });
});

describe('AppLayout audit menu item (HU-071, T-071-10)', () => {
  beforeEach(() => {
    openAllNavGroups();
  });

  it('shows Auditoría with auditoria.ver GLOBAL', async () => {
    renderWithProviders(
      <AppLayout>
        <p>Contenido</p>
      </AppLayout>,
      { permissions: [{ code: 'auditoria.ver', scope: 'GLOBAL' }] },
    );

    const link = await screen.findByRole('link', { name: 'Auditoría' });
    expect(link).toHaveAttribute('href', '/auditoria');
  });

  it('hides Auditoría without auditoria.ver', async () => {
    renderWithProviders(
      <AppLayout>
        <p>Contenido</p>
      </AppLayout>,
      { permissions: [{ code: 'instrumento.aprobar', scope: 'GLOBAL' }] },
    );

    await screen.findByRole('link', { name: /Instrumentos por aprobar/i });
    expect(screen.queryByRole('link', { name: 'Auditoría' })).not.toBeInTheDocument();
  });

  it('hides Auditoría when the permission is not Global', async () => {
    renderWithProviders(
      <AppLayout>
        <p>Contenido</p>
      </AppLayout>,
      {
        permissions: [
          { code: 'auditoria.ver', scope: 'OWN' },
          { code: 'instrumento.aprobar', scope: 'GLOBAL' },
        ],
      },
    );

    await screen.findByRole('link', { name: /Instrumentos por aprobar/i });
    expect(screen.queryByRole('link', { name: 'Auditoría' })).not.toBeInTheDocument();
  });
});

describe('AppLayout backups menu item (HU-072, T-072-14)', () => {
  beforeEach(() => {
    openAllNavGroups();
  });

  it('shows Backups with backup.descargar GLOBAL', async () => {
    renderWithProviders(
      <AppLayout>
        <p>Contenido</p>
      </AppLayout>,
      { permissions: [{ code: 'backup.descargar', scope: 'GLOBAL' }] },
    );

    const link = await screen.findByRole('link', { name: 'Backups' });
    expect(link).toHaveAttribute('href', '/backups');
  });

  it('hides Backups without backup.descargar, even with backup.ejecutar', async () => {
    renderWithProviders(
      <AppLayout>
        <p>Contenido</p>
      </AppLayout>,
      {
        permissions: [
          { code: 'backup.ejecutar', scope: 'GLOBAL' },
          { code: 'instrumento.aprobar', scope: 'GLOBAL' },
        ],
      },
    );

    await screen.findByRole('link', { name: /Instrumentos por aprobar/i });
    expect(screen.queryByRole('link', { name: 'Backups' })).not.toBeInTheDocument();
  });

  it('hides Backups when the permission is not Global', async () => {
    renderWithProviders(
      <AppLayout>
        <p>Contenido</p>
      </AppLayout>,
      {
        permissions: [
          { code: 'backup.descargar', scope: 'OWN' },
          { code: 'instrumento.aprobar', scope: 'GLOBAL' },
        ],
      },
    );

    await screen.findByRole('link', { name: /Instrumentos por aprobar/i });
    expect(screen.queryByRole('link', { name: 'Backups' })).not.toBeInTheDocument();
  });

  it('opens and closes the mobile menu from the shared store (HU-095, T-095-04)', async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <AppLayout>
        <p>Contenido</p>
      </AppLayout>,
    );

    const opener = await screen.findByRole('button', { name: 'Abrir menú de navegación' });
    await user.click(opener);
    expect(useSidebarStore.getState().mobileOpen).toBe(true);
    expect(await screen.findByRole('button', { name: 'Cerrar menú de navegación' })).toBeVisible();

    act(() => {
      useSidebarStore.getState().close();
    });
    expect(await screen.findByRole('button', { name: 'Abrir menú de navegación' })).toHaveAttribute(
      'aria-expanded',
      'false',
    );

    act(() => {
      useSidebarStore.getState().open();
    });
    expect(
      await screen.findByRole('button', { name: 'Cerrar menú de navegación' }),
    ).toHaveAttribute('aria-expanded', 'true');
  });
});
