import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { server } from '@/test/msw/server';
import { renderWithProviders } from '@/test/render';
import {
  SAMPLE_RESPONSE_SCALES,
  SAMPLE_SURVEY_DTO,
  makeSessionSurveysResponse,
} from '../test/surveys-fixtures';
import { SurveyBuilderPage } from './SurveyBuilderPage';

const FULL_PERMISSIONS = [
  { code: 'encuesta.ver', scope: 'GLOBAL' as const },
  { code: 'encuesta.editar', scope: 'GLOBAL' as const },
];

const READ_ONLY_PERMISSIONS = [{ code: 'encuesta.ver', scope: 'GLOBAL' as const }];

function createGate() {
  let release!: () => void;
  const promise = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { promise, release };
}

function setupScalesHandler() {
  server.use(
    http.get('*/response-scales', () => HttpResponse.json({ items: SAMPLE_RESPONSE_SCALES })),
  );
}

describe('SurveyBuilderPage (HU-034, T-034-34)', () => {
  it('shows a loading state and then the surveys of the session', async () => {
    const gate = createGate();
    setupScalesHandler();
    server.use(
      http.get('*/sessions/:sessionId/surveys', async () => {
        await gate.promise;
        return HttpResponse.json(makeSessionSurveysResponse([SAMPLE_SURVEY_DTO]));
      }),
    );

    renderWithProviders(<SurveyBuilderPage sessionId="sess-1" />, {
      withRouter: true,
      permissions: FULL_PERMISSIONS,
    });

    expect(
      (await screen.findAllByText(/cargando encuestas de la sesión/i)).length,
    ).toBeGreaterThanOrEqual(1);
    gate.release();

    expect(
      await screen.findByRole('heading', { name: SAMPLE_SURVEY_DTO.title }),
    ).toBeInTheDocument();
  });

  it('shows the empty state with the create action', async () => {
    setupScalesHandler();
    server.use(
      http.get('*/sessions/:sessionId/surveys', () =>
        HttpResponse.json(makeSessionSurveysResponse([])),
      ),
    );

    renderWithProviders(<SurveyBuilderPage sessionId="sess-1" />, {
      withRouter: true,
      permissions: FULL_PERMISSIONS,
    });

    expect(await screen.findByText('Aún no hay encuestas registradas')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Crear encuesta' })[0]).toBeEnabled();
  });

  it('shows one section per process with its questions (CA1)', async () => {
    setupScalesHandler();
    server.use(
      http.get('*/sessions/:sessionId/surveys', () =>
        HttpResponse.json(makeSessionSurveysResponse([SAMPLE_SURVEY_DTO])),
      ),
    );

    renderWithProviders(<SurveyBuilderPage sessionId="sess-1" />, {
      withRouter: true,
      permissions: FULL_PERMISSIONS,
    });

    const oeHeading = await screen.findByRole('heading', { name: 'Revisión OE 2026' });
    const agHeading = screen.getByRole('heading', { name: 'Medición indirecta AG 2026' });

    const oeSection = oeHeading.closest('section')!;
    const agSection = agHeading.closest('section')!;

    expect(within(oeSection).getByText('¿Considera vigente el OEP1?')).toBeInTheDocument();
    expect(within(agSection).getAllByText('AG-C01').length).toBeGreaterThanOrEqual(1);
  });

  it('shows the respondent data, the declaration and the three open questions (CA3)', async () => {
    setupScalesHandler();
    server.use(
      http.get('*/sessions/:sessionId/surveys', () =>
        HttpResponse.json(makeSessionSurveysResponse([SAMPLE_SURVEY_DTO])),
      ),
    );

    renderWithProviders(<SurveyBuilderPage sessionId="sess-1" />, {
      withRouter: true,
      permissions: FULL_PERMISSIONS,
    });

    const respHeading = await screen.findByRole('heading', {
      name: 'Datos del encuestado y declaración',
    });
    const respSection = respHeading.closest('section')!;
    expect(within(respSection).getAllByText('Nombres y apellidos').length).toBeGreaterThanOrEqual(
      1,
    );
    expect(
      within(respSection).getByText('Documento Nacional de Identidad (DNI)'),
    ).toBeInTheDocument();
    expect(within(respSection).getByText('Cargo o institución')).toBeInTheDocument();
    expect(
      within(respSection).getByText('Declaración de participación voluntaria'),
    ).toBeInTheDocument();

    const openHeading = screen.getByRole('heading', {
      name: 'Preguntas abiertas de mejora continua',
    });
    const openSection = openHeading.closest('section')!;
    expect(within(openSection).getAllByRole('listitem')).toHaveLength(3);
  });

  it('warns about the questions without scale (CA4)', async () => {
    setupScalesHandler();
    server.use(
      http.get('*/sessions/:sessionId/surveys', () =>
        HttpResponse.json(makeSessionSurveysResponse([SAMPLE_SURVEY_DTO])),
      ),
    );

    renderWithProviders(<SurveyBuilderPage sessionId="sess-1" />, {
      withRouter: true,
      permissions: FULL_PERMISSIONS,
    });

    expect(await screen.findByText('1 pregunta sin escala')).toBeInTheDocument();
  });

  it('creates a survey with the title and shows its sections', async () => {
    const user = userEvent.setup();
    setupScalesHandler();
    let surveys = [] as (typeof SAMPLE_SURVEY_DTO)[];

    server.use(
      http.get('*/sessions/:sessionId/surveys', () =>
        HttpResponse.json(makeSessionSurveysResponse(surveys)),
      ),
      http.post('*/sessions/:sessionId/surveys', async ({ request }) => {
        const body = (await request.json()) as { title: string };
        const created = { ...SAMPLE_SURVEY_DTO, title: body.title };
        surveys = [created];
        return HttpResponse.json(created, { status: 201 });
      }),
    );

    renderWithProviders(<SurveyBuilderPage sessionId="sess-1" />, {
      withRouter: true,
      permissions: FULL_PERMISSIONS,
    });

    await screen.findByText('Aún no hay encuestas registradas');
    await user.click(screen.getAllByRole('button', { name: 'Crear encuesta' })[0]!);

    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText('Título de la encuesta'), 'Encuesta comité 2027');
    await user.click(within(dialog).getByRole('button', { name: 'Crear encuesta' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(
      await screen.findByRole('heading', { name: 'Encuesta comité 2027' }),
    ).toBeInTheDocument();
  });

  it('shows the server message when the title already exists (409)', async () => {
    const user = userEvent.setup();
    setupScalesHandler();
    server.use(
      http.get('*/sessions/:sessionId/surveys', () =>
        HttpResponse.json(makeSessionSurveysResponse([])),
      ),
      http.post('*/sessions/:sessionId/surveys', () =>
        HttpResponse.json(
          {
            error: {
              code: 'CONFLICT',
              message: 'Ya existe una encuesta con ese título en la sesión',
            },
          },
          { status: 409 },
        ),
      ),
    );

    renderWithProviders(<SurveyBuilderPage sessionId="sess-1" />, {
      withRouter: true,
      permissions: FULL_PERMISSIONS,
    });

    await screen.findByText('Aún no hay encuestas registradas');
    await user.click(screen.getAllByRole('button', { name: 'Crear encuesta' })[0]!);
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText('Título de la encuesta'), 'Encuesta repetida');
    await user.click(within(dialog).getByRole('button', { name: 'Crear encuesta' }));

    expect(
      await within(dialog).findByText('Ya existe una encuesta con ese título en la sesión'),
    ).toBeInTheDocument();
  });

  it('hides the actions without the encuesta.editar permission', async () => {
    setupScalesHandler();
    server.use(
      http.get('*/sessions/:sessionId/surveys', () =>
        HttpResponse.json(makeSessionSurveysResponse([SAMPLE_SURVEY_DTO])),
      ),
    );

    renderWithProviders(<SurveyBuilderPage sessionId="sess-1" />, {
      withRouter: true,
      permissions: READ_ONLY_PERMISSIONS,
    });

    expect(
      await screen.findByRole('heading', { name: SAMPLE_SURVEY_DTO.title }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Crear encuesta' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Editar/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Subir/i })).not.toBeInTheDocument();
  });

  it('shows a draft-only notice and no actions when the survey is not a draft', async () => {
    setupScalesHandler();
    server.use(
      http.get('*/sessions/:sessionId/surveys', () =>
        HttpResponse.json(
          makeSessionSurveysResponse([{ ...SAMPLE_SURVEY_DTO, status: 'PUBLISHED' }]),
        ),
      ),
    );

    renderWithProviders(<SurveyBuilderPage sessionId="sess-1" />, {
      withRouter: true,
      permissions: FULL_PERMISSIONS,
    });

    expect(await screen.findByText('Esta encuesta ya no admite cambios.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Editar pregunta/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Bajar pregunta/i })).not.toBeInTheDocument();
  });

  it('moves a question down and disables the move buttons while the request is in flight', async () => {
    const user = userEvent.setup();
    const gate = createGate();
    setupScalesHandler();
    let currentSurvey = SAMPLE_SURVEY_DTO;

    server.use(
      http.get('*/sessions/:sessionId/surveys', () =>
        HttpResponse.json(makeSessionSurveysResponse([currentSurvey])),
      ),
      http.put('*/surveys/:surveyId/order', async () => {
        await gate.promise;
        const respSection = currentSurvey.sections[0]!;
        const [first, second, ...rest] = respSection.questions;
        currentSurvey = {
          ...currentSurvey,
          sections: [
            {
              ...respSection,
              questions: [{ ...second!, order: 1 }, { ...first!, order: 2 }, ...rest],
            },
            ...currentSurvey.sections.slice(1),
          ],
        };
        return HttpResponse.json(currentSurvey);
      }),
    );

    renderWithProviders(<SurveyBuilderPage sessionId="sess-1" />, {
      withRouter: true,
      permissions: FULL_PERMISSIONS,
    });

    const moveDownBtn = await screen.findByRole('button', {
      name: 'Bajar pregunta: Nombres y apellidos',
    });
    await user.click(moveDownBtn);

    expect(moveDownBtn).toBeDisabled();
    gate.release();

    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'Subir pregunta: Nombres y apellidos' }),
      ).toBeEnabled(),
    );
  });

  it('shows an error state with retry when the list fails', async () => {
    const user = userEvent.setup();
    let shouldFail = true;
    setupScalesHandler();

    server.use(
      http.get('*/sessions/:sessionId/surveys', () => {
        if (shouldFail) {
          return HttpResponse.json({ message: 'Fallo temporal' }, { status: 500 });
        }
        return HttpResponse.json(makeSessionSurveysResponse([SAMPLE_SURVEY_DTO]));
      }),
    );

    renderWithProviders(<SurveyBuilderPage sessionId="sess-1" />, {
      withRouter: true,
      permissions: FULL_PERMISSIONS,
    });

    const retryBtn = await screen.findByRole('button', { name: 'Reintentar' });
    shouldFail = false;
    await user.click(retryBtn);

    expect(
      await screen.findByRole('heading', { name: SAMPLE_SURVEY_DTO.title }),
    ).toBeInTheDocument();
  });
});
