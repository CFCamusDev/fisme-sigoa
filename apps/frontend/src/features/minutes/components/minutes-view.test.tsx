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
        order: 1,
        description: 'Foto de apertura de sesión',
        fileName: 'apertura.jpg',
        mimeType: 'image/jpeg' as const,
        sizeBytes: 2048,
      },
    ],
    omittedEvidenceCount: 0,
  };

  it('lists the frozen evidence of a voided minutes', () => {
    const voided = makeMinutes({
      status: 'VOIDED',
      reviewSnapshot: baseSnapshot,
    });

    renderWithProviders(<MinutesView minutes={voided} />, { withRouter: false });

    expect(screen.getByRole('heading', { name: 'Evidencias fotográficas' })).toBeInTheDocument();
    expect(screen.getByText('Foto de apertura de sesión')).toBeInTheDocument();
    expect(screen.getByText(/apertura\.jpg/)).toBeInTheDocument();
  });

  it('shows the omitted evidence note in a voided minutes', () => {
    const voidedWithOmitted = makeMinutes({
      status: 'VOIDED',
      reviewSnapshot: {
        ...baseSnapshot,
        evidences: [],
        omittedEvidenceCount: 2,
      },
    });

    renderWithProviders(<MinutesView minutes={voidedWithOmitted} />, { withRouter: false });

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

    renderWithProviders(<MinutesView minutes={draft} />, { withRouter: false });

    expect(
      screen.queryByRole('heading', { name: 'Evidencias fotográficas' }),
    ).not.toBeInTheDocument();
  });

  it('shows the early close warning with the reason', () => {
    const withEarlyClose = makeMinutes({
      content: {
        schemaVersion: 1,
        general: {
          sessionDate: '2026-12-10',
          startTime: '10:00',
          modality: 'VIRTUAL',
          meetingUrl: 'https://meet.example.test/1',
          recordingUrl: null,
          convenedBy: 'Dirección EPIS',
        },
        agenda: [{ number: 1, item: 'Agenda' }],
        attendees: [{ number: 1, name: 'Ana Prueba', role: null }],
        results: [
          {
            surveyId: 'surv-1',
            surveyTitle: 'Encuesta de OE',
            totalRespondents: 1,
            items: [],
            earlyClose: {
              minRequired: 3,
              reason: 'Fin de periodo académico',
            },
          },
        ],
      },
    });

    renderWithProviders(<MinutesView minutes={withEarlyClose} />, { withRouter: false });

    expect(
      screen.getByText(
        'Cierre anticipado: 1 de 3 respuestas mínimas. Motivo: Fin de periodo académico',
      ),
    ).toBeInTheDocument();
  });
});
