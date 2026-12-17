import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { server } from '@/test/msw/server';
import { renderWithProviders } from '@/test/render';
import { ImprovementActionPage } from './improvement-action-page';

function createGate() {
  let release: () => void = () => undefined;
  const opened = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { opened, release };
}

function setupPermissions(permissions: readonly { code: string; scope: 'GLOBAL' | 'OWN' }[]) {
  server.use(http.get('*/me/permissions', () => HttpResponse.json({ permissions })));
}

function mockCatalogWithApprovedVersion() {
  const version = {
    id: 'ver-1',
    programId: 'prog-1',
    number: 1,
    status: 'APPROVED' as const,
    basedOnVersionId: null,
    objectiveCount: 1,
    attributeCount: 1,
    createdAt: '2026-01-01T00:00:00.000Z',
  };
  server.use(
    http.get('*/catalog-versions', () => HttpResponse.json({ items: [version] })),
    http.get('*/catalog-versions/ver-1', () =>
      HttpResponse.json({
        version,
        history: {
          validFrom: '2026-01-01T00:00:00.000Z',
          validUntil: null,
          resolutions: [],
        },
        objectives: [
          {
            id: 'oe-1',
            code: 'OEP1',
            statement: 'Objetivo 1',
            order: 1,
            updatedAt: '2026-01-01T00:00:00.000Z',
          },
        ],
        attributes: [
          {
            id: 'ag-1',
            code: 'AG-C01',
            name: 'Conocimientos',
            statement: 'Stmt',
            order: 1,
            updatedAt: '2026-01-01T00:00:00.000Z',
          },
        ],
      }),
    ),
  );
}

function mockCommitteeWithMembers() {
  server.use(
    http.get('*/quality-committees/current', () =>
      HttpResponse.json({
        committee: {
          id: 'com-1',
          periodStart: '2026-01-01',
          periodEnd: '2027-12-31',
          isCurrent: true,
          members: [
            {
              id: 'member-1',
              fullName: 'Elena Quispe Huamán',
              degree: 'Mg.',
              position: 'PRESIDENT',
              userId: 'user-1',
              linkedUserName: 'Elena Quispe Huamán',
            },
          ],
        },
        actorMembership: null,
        alerts: [],
      }),
    ),
  );
}

function mockCommitteeWithoutMembers() {
  server.use(
    http.get('*/quality-committees/current', () =>
      HttpResponse.json({
        committee: {
          id: 'com-1',
          periodStart: '2026-01-01',
          periodEnd: '2027-12-31',
          isCurrent: true,
          members: [],
        },
        actorMembership: null,
        alerts: [],
      }),
    ),
  );
}

describe('ImprovementActionPage (HU-096, T-096-08)', () => {
  it('warns before saving when the committee has no members', async () => {
    mockCommitteeWithoutMembers();
    mockCatalogWithApprovedVersion();
    setupPermissions([{ code: 'comite.editar', scope: 'GLOBAL' }]);

    renderWithProviders(<ImprovementActionPage prefill={{ attributeResultId: 'res-1' }} />, {
      permissions: [{ code: 'comite.editar', scope: 'GLOBAL' }],
    });

    const notes = await screen.findAllByRole('note');
    expect(notes).toHaveLength(1);
    expect(notes[0]).toHaveTextContent(
      'el Comité de Calidad vigente debe tener miembros para asignar el responsable',
    );
    expect(screen.queryByRole('button', { name: /guardar|registrar/i })).not.toBeInTheDocument();
  });

  it('links to Comité de Calidad only with permission', async () => {
    mockCommitteeWithoutMembers();
    mockCatalogWithApprovedVersion();
    setupPermissions([{ code: 'comite.editar', scope: 'GLOBAL' }]);

    renderWithProviders(<ImprovementActionPage prefill={{ attributeResultId: 'res-1' }} />, {
      permissions: [{ code: 'comite.editar', scope: 'GLOBAL' }],
    });

    const link = await screen.findByRole('link', { name: /Ir a Comité de Calidad/ });
    expect(link).toHaveAttribute('href', '/comite-calidad');
  });

  it('explains who to ask without permission', async () => {
    mockCommitteeWithoutMembers();
    mockCatalogWithApprovedVersion();
    setupPermissions([{ code: 'accion_mejora.editar', scope: 'GLOBAL' }]);

    renderWithProviders(<ImprovementActionPage prefill={{ attributeResultId: 'res-1' }} />, {
      permissions: [{ code: 'accion_mejora.editar', scope: 'GLOBAL' }],
    });

    expect(await screen.findByText('Pídelo al Presidente del Comité.')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Ir a Comité de Calidad/ })).not.toBeInTheDocument();
  });

  it('warns when no catalog version is approved', async () => {
    mockCommitteeWithMembers();
    server.use(http.get('*/catalog-versions', () => HttpResponse.json({ items: [] })));
    setupPermissions([{ code: 'catalogo.editar', scope: 'GLOBAL' }]);

    renderWithProviders(<ImprovementActionPage prefill={{ attributeResultId: 'res-1' }} />, {
      permissions: [{ code: 'catalogo.editar', scope: 'GLOBAL' }],
    });

    const note = await screen.findByRole('note');
    expect(note).toHaveTextContent('no hay una versión aprobada del catálogo de OE y AG');
    expect(await screen.findByRole('link', { name: /Ir a Catálogo/ })).toHaveAttribute(
      'href',
      '/catalogo/versiones',
    );
  });
});

describe('ImprovementActionPage (HU-096, T-096-09)', () => {
  function mockResultsBelowTarget() {
    server.use(
      http.get('*/results/attributes/below-target', () =>
        HttpResponse.json({
          semester: '2026-II',
          items: [
            {
              attributeResultId: 'res-1',
              attributeId: 'ag-1',
              attributeCode: 'AG-C01',
              attributeName: 'Conocimientos',
              combinedAchievement: 64.5,
              target: 70,
              gap: 5.5,
            },
          ],
        }),
      ),
    );
  }

  async function fillValidForm(user: ReturnType<typeof userEvent.setup>) {
    await user.type(
      await screen.findByLabelText(/Nombre de la acción/i),
      'Reforzar talleres de bases de datos',
    );
    await user.type(
      screen.getByLabelText(/Descripción/i),
      'Implementar sesiones prácticas semanales.',
    );
    await user.click(screen.getByRole('checkbox', { name: /OEP1/i }));
    await user.type(screen.getByLabelText(/Plazo/i), '2027-06-30');
    await user.selectOptions(screen.getByLabelText(/Responsable/i), 'member-1');
    await user.type(screen.getByLabelText(/Recursos/i), 'Laboratorio de cómputo');
    await user.type(screen.getByLabelText(/Metas/i), 'Superar el 70 % de logro');
  }

  it('offers to view the action and go to the plan', async () => {
    const user = userEvent.setup({ delay: null });
    const gate = createGate();
    mockCommitteeWithMembers();
    mockCatalogWithApprovedVersion();
    mockResultsBelowTarget();
    setupPermissions([{ code: 'plan_mejora.ver', scope: 'GLOBAL' }]);

    server.use(
      http.post('*/improvement-actions', async () => {
        await gate.opened;
        return HttpResponse.json(
          {
            id: 'action-1',
            code: 'AM-EPIS-01/2027',
            year: 2027,
            sequence: 1,
            sourceType: 'ATTRIBUTE_RESULT',
            attributeResultId: 'res-1',
            minutesId: null,
            name: 'Reforzar talleres de bases de datos',
            description: 'Implementar sesiones prácticas semanales.',
            attributeIds: ['ag-1'],
            objectiveIds: ['oe-1'],
            deadline: '2027-06-30',
            resources: 'Laboratorio de cómputo',
            goals: 'Superar el 70 % de logro',
            responsibleMemberId: 'member-1',
            status: 'IDENTIFIED',
            planId: null,
            startedAt: null,
            createdAt: '2027-03-10T15:00:00.000Z',
          },
          { status: 201 },
        );
      }),
    );

    renderWithProviders(
      <ImprovementActionPage prefill={{ attributeResultId: 'res-1', attributeId: 'ag-1' }} />,
      { permissions: [{ code: 'plan_mejora.ver', scope: 'GLOBAL' }] },
    );

    await fillValidForm(user);
    const submitButton = screen.getByRole('button', { name: /^Registrar acción$/i });
    await Promise.all([
      user.click(submitButton),
      (async () => {
        expect(await screen.findByRole('button', { name: /Registrando/i })).toBeDisabled();
        gate.release();
      })(),
    ]);

    expect(await screen.findByText(/Acción de mejora registrada/i)).toBeInTheDocument();
    expect(screen.getByText(/Se registró la acción de mejora/i)).toHaveTextContent(
      'Se registró la acción de mejora AM-EPIS-01/2027.',
    );
    expect(screen.getByRole('link', { name: 'Ver la acción' })).toHaveAttribute(
      'href',
      '/acciones-mejora/action-1',
    );
    expect(screen.getByRole('link', { name: 'Ir al plan de mejora' })).toHaveAttribute(
      'href',
      '/planes-mejora',
    );
  });

  it('says the action stays Identified until grouped', async () => {
    const user = userEvent.setup({ delay: null });
    mockCommitteeWithMembers();
    mockCatalogWithApprovedVersion();
    mockResultsBelowTarget();
    setupPermissions([{ code: 'accion_mejora.editar', scope: 'GLOBAL' }]);

    server.use(
      http.post('*/improvement-actions', () =>
        HttpResponse.json(
          {
            id: 'action-2',
            code: 'AM-EPIS-02/2027',
            year: 2027,
            sequence: 2,
            sourceType: 'ATTRIBUTE_RESULT',
            attributeResultId: 'res-1',
            minutesId: null,
            name: 'Reforzar talleres de bases de datos',
            description: 'Implementar sesiones prácticas semanales.',
            attributeIds: ['ag-1'],
            objectiveIds: ['oe-1'],
            deadline: '2027-06-30',
            resources: 'Laboratorio de cómputo',
            goals: 'Superar el 70 % de logro',
            responsibleMemberId: 'member-1',
            status: 'IDENTIFIED',
            planId: null,
            startedAt: null,
            createdAt: '2027-03-10T15:00:00.000Z',
          },
          { status: 201 },
        ),
      ),
    );

    renderWithProviders(
      <ImprovementActionPage prefill={{ attributeResultId: 'res-1', attributeId: 'ag-1' }} />,
      { permissions: [{ code: 'accion_mejora.editar', scope: 'GLOBAL' }] },
    );

    await fillValidForm(user);
    await user.click(screen.getByRole('button', { name: /^Registrar acción$/i }));

    expect(await screen.findByText(/Identificada/i)).toBeInTheDocument();
    expect(screen.getByText(/hasta agruparla en un plan de mejora/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ver la acción' })).toHaveAttribute(
      'href',
      '/acciones-mejora/action-2',
    );
    expect(screen.queryByRole('link', { name: 'Ir al plan de mejora' })).not.toBeInTheDocument();
    expect(await screen.findByText('Pídelo al Presidente del Comité.')).toBeInTheDocument();
  });
});
