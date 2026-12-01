import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { describe, expect, it, vi } from 'vitest';
import { server } from '@/test/msw/server';
import { renderWithProviders } from '@/test/render';
import {
  SAMPLE_AG_QUESTION,
  SAMPLE_OPEN_QUESTIONS,
  SAMPLE_RESPONDENT_QUESTIONS,
  SAMPLE_RESPONSE_SCALES,
} from '../test/surveys-fixtures';
import { SurveyQuestionEditor } from './SurveyQuestionEditor';

function createGate() {
  let release!: () => void;
  const promise = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { promise, release };
}

describe('SurveyQuestionEditor (HU-034, T-034-34)', () => {
  it('shows the official statement of a graduate attribute as read only (CA2)', () => {
    renderWithProviders(
      <SurveyQuestionEditor
        sessionId="sess-1"
        question={SAMPLE_AG_QUESTION}
        open
        onOpenChange={vi.fn()}
        scales={SAMPLE_RESPONSE_SCALES}
      />,
      { withRouter: false },
    );

    expect(screen.getByText(/Enunciado oficial del catálogo \(AG-C01\)/)).toBeInTheDocument();
    expect(screen.getByText(SAMPLE_AG_QUESTION.officialStatement!)).toBeInTheDocument();
  });

  it('saves only the changed fields', async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    let capturedBody: Record<string, unknown> | null = null;

    server.use(
      http.patch('*/survey-questions/:id', async ({ request }) => {
        capturedBody = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json({
          ...SAMPLE_AG_QUESTION,
          text: String(capturedBody.text ?? SAMPLE_AG_QUESTION.text),
        });
      }),
    );

    renderWithProviders(
      <SurveyQuestionEditor
        sessionId="sess-1"
        question={SAMPLE_AG_QUESTION}
        open
        onOpenChange={onOpenChange}
        scales={SAMPLE_RESPONSE_SCALES}
      />,
      { withRouter: false },
    );

    const textarea = screen.getByLabelText('Texto de la pregunta');
    await user.clear(textarea);
    await user.type(textarea, 'Pregunta adaptada para empleadores');
    await user.click(screen.getByRole('button', { name: 'Guardar' }));

    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    expect(capturedBody).toEqual({ text: 'Pregunta adaptada para empleadores' });
  });

  it('lets the user choose and clear the scale', async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    let capturedBody: Record<string, unknown> | null = null;

    server.use(
      http.patch('*/survey-questions/:id', async ({ request }) => {
        capturedBody = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json({
          ...SAMPLE_AG_QUESTION,
          scaleId: (capturedBody.scaleId as string | null | undefined) ?? null,
        });
      }),
    );

    renderWithProviders(
      <SurveyQuestionEditor
        sessionId="sess-1"
        question={SAMPLE_AG_QUESTION}
        open
        onOpenChange={onOpenChange}
        scales={SAMPLE_RESPONSE_SCALES}
      />,
      { withRouter: false },
    );

    const select = screen.getByLabelText('Escala de respuesta');
    await user.selectOptions(select, 'scale-num');
    await user.selectOptions(select, '');
    await user.click(screen.getByRole('button', { name: 'Guardar' }));

    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    expect(capturedBody).toEqual({ scaleId: null });
  });

  it('does not offer a scale for open questions', () => {
    renderWithProviders(
      <SurveyQuestionEditor
        sessionId="sess-1"
        question={SAMPLE_OPEN_QUESTIONS[0]!}
        open
        onOpenChange={vi.fn()}
        scales={SAMPLE_RESPONSE_SCALES}
      />,
      { withRouter: false },
    );

    expect(screen.queryByLabelText('Escala de respuesta')).not.toBeInTheDocument();
  });

  it('keeps the required flag checked and disabled for the respondent data and the declaration', () => {
    const { rerender } = renderWithProviders(
      <SurveyQuestionEditor
        sessionId="sess-1"
        question={SAMPLE_RESPONDENT_QUESTIONS[0]!}
        open
        onOpenChange={vi.fn()}
        scales={SAMPLE_RESPONSE_SCALES}
      />,
      { withRouter: false },
    );

    const checkbox = screen.getByLabelText('Respuesta obligatoria');
    expect(checkbox).toBeChecked();
    expect(checkbox).toBeDisabled();

    rerender(
      <SurveyQuestionEditor
        sessionId="sess-1"
        question={SAMPLE_RESPONDENT_QUESTIONS[3]!}
        open
        onOpenChange={vi.fn()}
        scales={SAMPLE_RESPONSE_SCALES}
      />,
    );

    expect(screen.getByLabelText('Respuesta obligatoria')).toBeChecked();
    expect(screen.getByLabelText('Respuesta obligatoria')).toBeDisabled();
  });

  it('rejects an empty text and a text longer than 2000 characters', async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <SurveyQuestionEditor
        sessionId="sess-1"
        question={SAMPLE_AG_QUESTION}
        open
        onOpenChange={vi.fn()}
        scales={SAMPLE_RESPONSE_SCALES}
      />,
      { withRouter: false },
    );

    const textarea = screen.getByLabelText('Texto de la pregunta');
    await user.clear(textarea);
    await user.click(screen.getByRole('button', { name: 'Guardar' }));

    expect(await screen.findByText('El texto de la pregunta es obligatorio')).toBeInTheDocument();

    await user.click(textarea);
    await user.paste('a'.repeat(2001));
    await user.click(screen.getByRole('button', { name: 'Guardar' }));

    expect(
      await screen.findByText('El texto de la pregunta no puede superar 2000 caracteres'),
    ).toBeInTheDocument();
  });

  it('disables save while the request is in flight', async () => {
    const user = userEvent.setup();
    const gate = createGate();
    const onOpenChange = vi.fn();

    server.use(
      http.patch('*/survey-questions/:id', async () => {
        await gate.promise;
        return HttpResponse.json({ ...SAMPLE_AG_QUESTION, text: 'Nuevo texto' });
      }),
    );

    renderWithProviders(
      <SurveyQuestionEditor
        sessionId="sess-1"
        question={SAMPLE_AG_QUESTION}
        open
        onOpenChange={onOpenChange}
        scales={SAMPLE_RESPONSE_SCALES}
      />,
      { withRouter: false },
    );

    const textarea = screen.getByLabelText('Texto de la pregunta');
    await user.clear(textarea);
    await user.type(textarea, 'Nuevo texto');
    await user.click(screen.getByRole('button', { name: 'Guardar' }));

    const savingBtn = screen.getByRole('button', { name: 'Guardando…' });
    expect(savingBtn).toBeDisabled();

    gate.release();
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
  });

  it('shows the server message on a 409', async () => {
    const user = userEvent.setup();
    server.use(
      http.patch('*/survey-questions/:id', () =>
        HttpResponse.json(
          {
            error: {
              code: 'CONFLICT',
              message: 'Solo se pueden editar preguntas de encuestas en borrador',
            },
          },
          { status: 409 },
        ),
      ),
    );

    renderWithProviders(
      <SurveyQuestionEditor
        sessionId="sess-1"
        question={SAMPLE_AG_QUESTION}
        open
        onOpenChange={vi.fn()}
        scales={SAMPLE_RESPONSE_SCALES}
      />,
      { withRouter: false },
    );

    const textarea = screen.getByLabelText('Texto de la pregunta');
    await user.clear(textarea);
    await user.type(textarea, 'Nuevo texto');
    await user.click(screen.getByRole('button', { name: 'Guardar' }));

    expect(
      await screen.findByText('Solo se pueden editar preguntas de encuestas en borrador'),
    ).toBeInTheDocument();
  });
});
