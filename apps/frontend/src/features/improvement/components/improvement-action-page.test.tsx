import { screen } from '@testing-library/react';
import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { server } from '@/test/msw/server';
import { renderWithProviders } from '@/test/render';
import { ImprovementActionPage } from './improvement-action-page';

function setupPermissions(permissions: readonly { code: string; scope: 'GLOBAL' | 'OWN' }[]) {
  server.use(http.get('*/me/permissions', () => HttpResponse.json({ permissions })));
}

function mockCatalogWithApprovedVersion() {
  server.use(
    http.get('*/catalog-versions', () =>
      HttpResponse.json({
        items: [
          {
            id: 'ver-1',
            number: 1,
            status: 'APPROVED',
            createdAt: '2026-01-01T00:00:00.000Z',
          },
        ],
      }),
    ),
    http.get('*/catalog-versions/ver-1', () =>
      HttpResponse.json({
        id: 'ver-1',
        number: 1,
        status: 'APPROVED',
        objectives: [{ id: 'oe-1', code: 'OEP1', statement: 'Objetivo 1', order: 1 }],
        attributes: [
          { id: 'ag-1', code: 'AG-C01', name: 'Conocimientos', statement: 'Stmt', order: 1 },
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
          members: [
            {
              id: 'member-1',
              fullName: 'Elena Quispe Huamán',
              degree: 'Mg.',
              position: 'PRESIDENT',
              userId: 'user-1',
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
