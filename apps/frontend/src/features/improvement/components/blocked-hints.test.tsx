import { screen, waitFor } from '@testing-library/react';
import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { server } from '@/test/msw/server';
import { renderWithProviders } from '@/test/render';
import { ImprovementActionPage } from './improvement-action-page';
import { SubmitImprovementPlanForm } from './submit-improvement-plan-form';

function grant(code: string, scope: 'GLOBAL' | 'OWN' = 'GLOBAL') {
  server.use(
    http.get('*/me/permissions', () => HttpResponse.json({ permissions: [{ code, scope }] })),
  );
}

function committeeWithoutMembers() {
  server.use(
    http.get('*/quality-committees/current', () =>
      HttpResponse.json({ committee: null, actorMembership: null, alerts: [] }),
    ),
    http.get('*/catalog-versions', () => HttpResponse.json({ items: [] })),
  );
}

describe('Blocked hints in improvement (HU-095, CA9)', () => {
  it('explains the missing committee and links to it with the permission', async () => {
    committeeWithoutMembers();
    grant('comite.editar');
    renderWithProviders(<ImprovementActionPage prefill={{ attributeResultId: 'res-1' }} />, {
      permissions: [{ code: 'comite.editar', scope: 'GLOBAL' }],
    });

    const note = await screen.findByRole('note');
    expect(note).toHaveTextContent('el Comité de Calidad vigente debe tener miembros');
    expect(await screen.findByRole('link', { name: /Ir a Comité de Calidad/ })).toHaveAttribute(
      'href',
      '/comite-calidad',
    );
  });

  it('asks the committee president when the user cannot edit the committee', async () => {
    committeeWithoutMembers();
    grant('accion_mejora.ver', 'OWN');
    renderWithProviders(<ImprovementActionPage prefill={{ attributeResultId: 'res-1' }} />, {
      permissions: [{ code: 'accion_mejora.ver', scope: 'OWN' }],
    });

    expect(await screen.findByText('Pídelo al Presidente del Comité.')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Ir a Comité de Calidad/ })).not.toBeInTheDocument();
  });

  it('explains the missing registered resolution when sending a plan', async () => {
    grant('resolucion.registrar');
    server.use(
      http.get('*/resolutions', () =>
        HttpResponse.json({ items: [], total: 0, totalPages: 0, page: 1, pageSize: 100 }),
      ),
    );
    renderWithProviders(
      <SubmitImprovementPlanForm planId="plan-1" onSubmitted={() => undefined} />,
      {
        permissions: [{ code: 'resolucion.registrar', scope: 'GLOBAL' }],
      },
    );

    const note = await screen.findByRole('note');
    expect(note).toHaveTextContent('resolución de Plan de mejora en estado Registrada');
    expect(await screen.findByRole('link', { name: /Regístrala en Resoluciones/ })).toHaveAttribute(
      'href',
      '/resoluciones',
    );
  });

  it('does not show the hint when a registered resolution exists', async () => {
    server.use(
      http.get('*/resolutions', () =>
        HttpResponse.json({
          items: [
            {
              id: 'res-1',
              type: 'IMPROVEMENT_PLAN',
              number: 'RD-PM-01/2027',
              issuedOn: '2027-04-02',
              status: 'REGISTERED',
              catalogVersionId: null,
              pdfFileId: null,
              approvedAt: null,
              approvedBy: null,
              hasLinkedImprovementPlan: false,
              createdAt: '2027-04-02T10:00:00.000Z',
              updatedAt: '2027-04-02T10:00:00.000Z',
            },
          ],
          total: 1,
          totalPages: 1,
          page: 1,
          pageSize: 100,
        }),
      ),
    );
    renderWithProviders(
      <SubmitImprovementPlanForm planId="plan-1" onSubmitted={() => undefined} />,
    );

    expect(await screen.findByRole('option', { name: /RD-PM-01\/2027/ })).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('note')).not.toBeInTheDocument());
  });
});
