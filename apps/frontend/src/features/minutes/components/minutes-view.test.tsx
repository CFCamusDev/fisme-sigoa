import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderWithProviders } from '@/test/render';
import { makeMinutes } from '../test/minutes-fixtures';
import { MinutesView } from './minutes-view';

describe('MinutesView (HU-096, T-096-28)', () => {
  const baseSnapshot = {
    frozenAt: '2026-12-12T09:00:00.000Z',
    signers: [{ fullName: 'Ana Paredes', degree: 'Dra.', position: 'PRESIDENT' as const }],
    evidences: [
      {
        evidenceId: 'ev-1',
        kind: 'PHOTO' as const,
        description: 'Foto de apertura de sesión',
        fileName: 'apertura.jpg',
        sizeBytes: 2048,
      },
    ],
    omittedEvidenceCount: 0,
  };

  it('lists the frozen evidence of a voided minutes', () => {
    const voided = makeMinutes({
      status: 'VOIDED',
      voidReason: 'Error en fecha de cierre',
      voidedAt: '2026-12-14T11:00:00.000Z',
      reviewSnapshot: baseSnapshot,
    });

    renderWithProviders(<MinutesView minutes={voided} />);

    expect(screen.getByRole('heading', { name: 'Evidencias fotográficas' })).toBeInTheDocument();
    expect(screen.getByText('Foto de apertura de sesión')).toBeInTheDocument();
    expect(screen.getByText(/apertura\.jpg/)).toBeInTheDocument();
  });

  it('shows the omitted evidence note in a voided minutes', () => {
    const voidedWithOmitted = makeMinutes({
      status: 'VOIDED',
      voidReason: 'Corregida por acta nueva',
      voidedAt: '2026-12-14T11:00:00.000Z',
      reviewSnapshot: {
        ...baseSnapshot,
        evidences: [],
        omittedEvidenceCount: 2,
      },
    });

    renderWithProviders(<MinutesView minutes={voidedWithOmitted} />);

    expect(screen.getByRole('heading', { name: 'Evidencias fotográficas' })).toBeInTheDocument();
    expect(
      screen.getByText(/2 evidencia\(s\) no se incluyó\(yeron\) en el PDF/i),
    ).toBeInTheDocument();
  });

  it('does not list evidence in a draft', () => {
    const draft = makeMinutes({
      status: 'DRAFT',
      reviewSnapshot: baseSnapshot,
    });

    renderWithProviders(<MinutesView minutes={draft} />);

    expect(
      screen.queryByRole('heading', { name: 'Evidencias fotográficas' }),
    ).not.toBeInTheDocument();
  });
});
