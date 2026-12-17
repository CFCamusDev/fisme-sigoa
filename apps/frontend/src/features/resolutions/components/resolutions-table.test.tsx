import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderWithProviders } from '@/test/render';
import { buildResolution } from '@/test/resolution-fixtures';
import { RESOLUTIONS_SCOPE_TEXT } from '../lib/resolution-labels';
import { ResolutionsTable } from './resolutions-table';

describe('ResolutionsTable (HU-096, T-096-47)', () => {
  it('names the three resolution types in the heading', async () => {
    renderWithProviders(
      <ResolutionsTable
        resolutions={[buildResolution({ id: 'res-1' })]}
        versionNumberById={new Map([['cv-2', 2]])}
      />,
      { permissions: [{ code: 'resolucion.ver', scope: 'GLOBAL' }] },
    );

    expect(
      await screen.findByRole('heading', { level: 2, name: 'Listado de resoluciones' }),
    ).toBeInTheDocument();
    expect(screen.getAllByText(RESOLUTIONS_SCOPE_TEXT).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/plan de mejora/i).length).toBeGreaterThanOrEqual(1);
  });

  it('hides approve for a plan resolution without a linked plan and explains why', async () => {
    renderWithProviders(
      <ResolutionsTable
        resolutions={[
          buildResolution({
            id: 'res-plan-unlinked',
            type: 'IMPROVEMENT_PLAN',
            number: 'RD-PM-01/2027',
            catalogVersionId: null,
            hasLinkedImprovementPlan: false,
          }),
          buildResolution({
            id: 'res-plan-linked',
            type: 'IMPROVEMENT_PLAN',
            number: 'RD-PM-02/2027',
            catalogVersionId: null,
            hasLinkedImprovementPlan: true,
          }),
        ]}
        versionNumberById={new Map()}
      />,
      {
        permissions: [
          { code: 'resolucion.ver', scope: 'GLOBAL' },
          { code: 'resolucion.aprobar', scope: 'GLOBAL' },
        ],
      },
    );

    expect(
      screen.queryByRole('button', { name: 'Aprobar resolución RD-PM-01/2027' }),
    ).not.toBeInTheDocument();
    expect(
      await screen.findByText(/Primero envía el plan a aprobación vinculando esta resolución/i),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ir a Planes de mejora' })).toHaveAttribute(
      'href',
      '/planes-mejora',
    );
    expect(
      screen.getByRole('button', { name: 'Aprobar resolución RD-PM-02/2027' }),
    ).toBeInTheDocument();
  });
});
