import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderWithProviders } from '@/test/render';
import { buildResolution } from '@/test/resolution-fixtures';
import { RESOLUTIONS_SCOPE_TEXT } from '../lib/resolution-labels';
import { ResolutionsTable } from './resolutions-table';

describe('ResolutionsTable (HU-096, T-096-47)', () => {
  it('names the three resolution types in the heading', () => {
    renderWithProviders(
      <ResolutionsTable
        resolutions={[buildResolution({ id: 'res-1' })]}
        versionNumberById={new Map([['cv-2', 2]])}
      />,
      { permissions: [{ code: 'resolucion.ver', scope: 'GLOBAL' }] },
    );

    expect(
      screen.getByRole('heading', { level: 2, name: 'Listado de resoluciones' }),
    ).toBeInTheDocument();
    expect(screen.getAllByText(RESOLUTIONS_SCOPE_TEXT).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/plan de mejora/i)).toBeInTheDocument();
  });
});
