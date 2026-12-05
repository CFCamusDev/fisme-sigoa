import { useState } from 'react';
import type { PublicSurveyDto } from '@sigoa/shared';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { PublicSurveyForm } from './PublicSurveyForm';

function makeSurvey(
  requiresRespondentData: boolean,
  representsInstitution = false,
): PublicSurveyDto {
  return {
    title: 'Encuesta de validación',
    access: {
      via: requiresRespondentData ? 'SESSION_LINK' : 'INVITATION',
      requiresRespondentData,
      representsInstitution,
    },
    sections: [
      {
        id: 'sec-resp',
        kind: 'RESPONDENT',
        title: 'Datos del participante',
        questions: [
          {
            id: 'q-decl',
            type: 'DECLARATION',
            text: 'Acepto participar voluntariamente',
            required: true,
            scale: null,
          },
        ],
      },
      {
        id: 'sec-oe',
        kind: 'PROCESS',
        title: 'Objetivos Educacionales',
        questions: [
          {
            id: 'q-oe1',
            type: 'OE',
            text: 'Evalúe el objetivo OEP1',
            required: true,
            scale: {
              levels: [
                { id: 'lvl-1', label: 'Bajo', value: 1 },
                { id: 'lvl-4', label: 'Alto', value: 4 },
              ],
            },
          },
        ],
      },
      {
        id: 'sec-open',
        kind: 'OPEN',
        title: 'Comentarios',
        questions: [
          {
            id: 'q-open',
            type: 'OPEN',
            text: 'Sugerencias',
            required: false,
            scale: null,
          },
        ],
      },
    ],
  };
}

describe('PublicSurveyForm (HU-038, T-038-31)', () => {
  it('renders sections and scales without identity fields for invitation access', () => {
    render(
      <PublicSurveyForm
        survey={makeSurvey(false)}
        isSubmitting={false}
        serverErrorMessage={null}
        onSubmit={vi.fn()}
      />,
    );

    expect(screen.getByText('Objetivos Educacionales')).toBeInTheDocument();
    expect(
      screen.getByRole('radiogroup', { name: /Evalúe el objetivo OEP1/i }),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText(/DNI/i)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/Nombres y apellidos/i)).not.toBeInTheDocument();
  });

  it('renders identity fields for session link and focuses first invalid field on submit', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();

    render(
      <PublicSurveyForm
        survey={makeSurvey(true)}
        isSubmitting={false}
        serverErrorMessage={null}
        onSubmit={onSubmit}
      />,
    );

    const dniInput = screen.getByLabelText(/DNI/i);
    expect(dniInput).toHaveAttribute('inputmode', 'numeric');
    expect(dniInput).toHaveAttribute('autocomplete', 'off');

    await user.click(screen.getByRole('button', { name: 'Enviar respuesta' }));

    await waitFor(() => {
      expect(screen.getByLabelText(/Nombres y apellidos/i)).toHaveFocus();
    });
    expect(screen.getByLabelText(/Nombres y apellidos/i)).toHaveAttribute('aria-invalid', 'true');
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('shows the institution help for employer session links', () => {
    const { rerender } = render(
      <PublicSurveyForm
        survey={makeSurvey(true, false)}
        isSubmitting={false}
        serverErrorMessage={null}
        onSubmit={vi.fn()}
      />,
    );

    expect(
      screen.queryByText('Ingresa el DNI de tu representante legal registrado'),
    ).not.toBeInTheDocument();

    rerender(
      <PublicSurveyForm
        survey={makeSurvey(true, true)}
        isSubmitting={false}
        serverErrorMessage={null}
        onSubmit={vi.fn()}
      />,
    );

    const help = screen.getByText('Ingresa el DNI de tu representante legal registrado');
    expect(help).toBeInTheDocument();
    expect(screen.getByLabelText(/DNI/i).getAttribute('aria-describedby')).toContain(help.id);
  });

  it('disables submit button while pending and blocks double click', async () => {
    const user = userEvent.setup();
    let releaseGate!: () => void;
    const gate = new Promise<void>((resolve) => {
      releaseGate = resolve;
    });
    const submitSpy = vi.fn();

    function ControlledWrapper() {
      const [submitting, setSubmitting] = useState(false);
      return (
        <PublicSurveyForm
          survey={makeSurvey(false)}
          isSubmitting={submitting}
          serverErrorMessage={null}
          onSubmit={async (payload) => {
            setSubmitting(true);
            submitSpy(payload);
            try {
              await gate;
            } finally {
              setSubmitting(false);
            }
          }}
        />
      );
    }

    render(<ControlledWrapper />);

    await user.click(screen.getByRole('radio', { name: /Alto/i }));
    await user.click(screen.getByRole('checkbox', { name: /Acepto participar voluntariamente/i }));

    const submitButton = screen.getByRole('button', { name: 'Enviar respuesta' });
    await user.click(submitButton);

    const busyButton = await screen.findByRole('button', { name: 'Enviando…' });
    expect(busyButton).toBeDisabled();
    expect(busyButton).toHaveAttribute('aria-disabled', 'true');

    await user.click(busyButton);
    expect(submitSpy).toHaveBeenCalledTimes(1);

    releaseGate();
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Enviar respuesta' })).toBeEnabled();
    });
  });
});
