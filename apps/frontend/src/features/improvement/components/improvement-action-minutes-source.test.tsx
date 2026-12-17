import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderWithProviders } from '@/test/render';
import { ImprovementActionMinutesSource } from './improvement-action-minutes-source';

describe('ImprovementActionMinutesSource (HU-096, T-096-61)', () => {
  it('says the link opens the current minutes and names the replacement', async () => {
    renderWithProviders(
      <ImprovementActionMinutesSource
        minutes={{
          id: 'min-1',
          sessionId: 'sess-1',
          number: 'AM-EPIS-01/2026',
          status: 'VOIDED',
          replacedByNumber: 'AM-EPIS-02/2026',
        }}
      />,
      {
        permissions: [{ code: 'acta.ver', scope: 'GLOBAL' }],
      },
    );

    expect(await screen.findByText('Acta AM-EPIS-01/2026')).toBeInTheDocument();
    expect(screen.getByText('Anulada')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ver el acta vigente de la sesión' })).toHaveAttribute(
      'href',
      '/sesiones/sess-1/acta',
    );
    expect(screen.getByText('Reemplazada por el acta AM-EPIS-02/2026')).toBeInTheDocument();
  });

  it('says there is no replacement yet', async () => {
    renderWithProviders(
      <ImprovementActionMinutesSource
        minutes={{
          id: 'min-1',
          sessionId: 'sess-1',
          number: 'AM-EPIS-01/2026',
          status: 'VOIDED',
          replacedByNumber: null,
        }}
      />,
      {
        permissions: [{ code: 'acta.ver', scope: 'GLOBAL' }],
      },
    );

    expect(
      await screen.findByRole('link', { name: 'Ver el acta vigente de la sesión' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Aún no tiene un acta que la reemplace')).toBeInTheDocument();
  });

  it('keeps the plain link for minutes that are not voided', async () => {
    renderWithProviders(
      <ImprovementActionMinutesSource
        minutes={{
          id: 'min-2',
          sessionId: 'sess-2',
          number: 'AM-EPIS-02/2026',
          status: 'SIGNED',
          replacedByNumber: null,
        }}
      />,
      {
        permissions: [{ code: 'acta.ver', scope: 'GLOBAL' }],
      },
    );

    expect(await screen.findByRole('link', { name: 'Ver acta' })).toHaveAttribute(
      'href',
      '/sesiones/sess-2/acta',
    );
    expect(
      screen.queryByRole('link', { name: 'Ver el acta vigente de la sesión' }),
    ).not.toBeInTheDocument();
  });

  it('shows the replacement number without a link when the user cannot view minutes', async () => {
    renderWithProviders(
      <ImprovementActionMinutesSource
        minutes={{
          id: 'min-1',
          sessionId: 'sess-1',
          number: 'AM-EPIS-01/2026',
          status: 'VOIDED',
          replacedByNumber: 'AM-EPIS-02/2026',
        }}
      />,
      {
        permissions: [{ code: 'accion_mejora.ver', scope: 'OWN' }],
      },
    );

    expect(await screen.findByText('Reemplazada por el acta AM-EPIS-02/2026')).toBeInTheDocument();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });
});
