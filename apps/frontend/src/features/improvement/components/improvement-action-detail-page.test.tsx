import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it } from 'vitest';
import type { ImprovementActionDetailDto } from '@sigoa/shared';
import { server } from '@/test/msw/server';
import { renderWithProviders } from '@/test/render';
import { ImprovementActionDetailPage } from './improvement-action-detail-page';

const OWN_PERMISSIONS = [
  { code: 'accion_mejora.ver', scope: 'OWN' },
  { code: 'accion_mejora.avanzar', scope: 'OWN' },
] as const;

const BASE: ImprovementActionDetailDto = {
  id: 'action-1',
  year: 2027,
  sequence: 1,
  code: 'AM-EPIS-01/2027',
  sourceType: 'ATTRIBUTE_RESULT',
  attributeResultId: 'res-1',
  minutesId: null,
  name: 'Reforzar bases de datos',
  description: 'Actualizar el sílabo',
  attributeIds: ['ag-1'],
  objectiveIds: ['oe-1'],
  deadline: '2027-06-30',
  resources: 'Laboratorio',
  goals: 'Subir al 70 %',
  responsibleMemberId: 'member-1',
  responsible: {
    id: 'member-1',
    fullName: 'Elena Quispe Huamán',
    degree: 'Mg.',
  },
  objectives: [
    {
      id: 'oe-1',
      code: 'OEP1',
      statement: 'Formar profesionales competentes en sistemas.',
    },
  ],
  attributes: [
    {
      id: 'ag-1',
      code: 'AG-C01',
      name: 'Conocimientos de ingeniería',
    },
  ],
  source: {
    type: 'ATTRIBUTE_RESULT',
    attributeResult: {
      attributeCode: 'AG-C01',
      attributeName: 'Conocimientos de ingeniería',
      semesterCode: '2026-II',
      combinedAchievement: 64.5,
      target: 70,
    },
    minutes: null,
  },
  status: 'APPROVED',
  planId: 'plan-1',
  startedAt: null,
  createdAt: '2027-03-10T15:00:00.000Z',
  followUps: [],
  report: null,
  impactEvaluation: null,
};

const STARTED: ImprovementActionDetailDto = {
  ...BASE,
  status: 'IN_PROGRESS',
  startedAt: '2027-04-05T14:00:00.000Z',
};

const FOLLOW_UP = {
  id: 'follow-1',
  actionId: 'action-1',
  progressPercent: 40,
  comment: 'Se actualizó el sílabo.',
  evidences: [{ url: 'https://example.com/silabo', description: 'Sílabo actualizado' }],
  createdBy: 'user-1',
  createdAt: '2027-04-20T16:00:00.000Z',
};

function servePermissions(permissions: readonly { code: string; scope: string }[]) {
  server.use(http.get('*/me/permissions', () => HttpResponse.json({ permissions })));
}

function serveAction(detail: ImprovementActionDetailDto) {
  server.use(http.get('*/improvement-actions/action-1', () => HttpResponse.json(detail)));
}

describe('ImprovementActionDetailPage (HU-066, T-066-18)', () => {
  beforeEach(() => {
    servePermissions(OWN_PERMISSIONS);
  });

  it('shows the follow-up history with its evidence links', async () => {
    serveAction({ ...STARTED, followUps: [FOLLOW_UP] });

    renderWithProviders(<ImprovementActionDetailPage actionId="action-1" />, {
      permissions: [...OWN_PERMISSIONS],
    });

    expect(await screen.findByText('Acción AM-EPIS-01/2027')).toBeInTheDocument();
    expect(screen.getByText('Historial de seguimiento (1)')).toBeInTheDocument();
    expect(screen.getByText('Avance: 40 %')).toBeInTheDocument();
    expect(screen.getByText('Se actualizó el sílabo.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Sílabo actualizado' })).toHaveAttribute(
      'href',
      'https://example.com/silabo',
    );
    expect(screen.getByRole('progressbar', { name: 'Avance del seguimiento' })).toHaveAttribute(
      'aria-valuenow',
      '40',
    );
  });

  it('shows an empty history and the start button for an approved action', async () => {
    serveAction(BASE);

    renderWithProviders(<ImprovementActionDetailPage actionId="action-1" />, {
      permissions: [...OWN_PERMISSIONS],
    });

    expect(await screen.findByText('Aún no hay seguimientos registrados.')).toBeInTheDocument();
    expect(screen.getByText('Aún no iniciada')).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Iniciar ejecución' })).toBeEnabled();
    expect(screen.queryByRole('form', { name: 'Registrar seguimiento' })).not.toBeInTheDocument();
  });

  it('hides the start button and the follow-up form without the advance permission', async () => {
    serveAction(BASE);
    servePermissions([{ code: 'accion_mejora.ver', scope: 'OWN' }]);

    renderWithProviders(<ImprovementActionDetailPage actionId="action-1" />, {
      permissions: [{ code: 'accion_mejora.ver', scope: 'OWN' }],
    });

    await screen.findByText('Acción AM-EPIS-01/2027');
    expect(screen.queryByRole('button', { name: 'Iniciar ejecución' })).not.toBeInTheDocument();
  });

  it.each([
    [403, 'No tienes permiso para ver esta acción de mejora.'],
    [404, 'No se encontró la acción de mejora.'],
    [500, 'No se pudo cargar la acción de mejora.'],
  ])('shows a message when loading fails with %s', async (status, message) => {
    server.use(
      http.get('*/improvement-actions/action-1', () =>
        HttpResponse.json({ error: { code: 'ERR', message: 'fallo' } }, { status }),
      ),
    );

    renderWithProviders(<ImprovementActionDetailPage actionId="action-1" />, {
      permissions: [...OWN_PERMISSIONS],
    });

    expect(await screen.findByText(message)).toBeInTheDocument();
  });

  it('sends a single advance request on double click and ends stable', async () => {
    const user = userEvent.setup();
    let current = BASE;
    let posts = 0;
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    server.use(
      http.get('*/improvement-actions/action-1', () => HttpResponse.json(current)),
      http.post('*/improvement-actions/action-1/advance', async () => {
        posts += 1;
        await gate;
        current = STARTED;
        return HttpResponse.json(withoutDetail(STARTED));
      }),
    );

    renderWithProviders(<ImprovementActionDetailPage actionId="action-1" />, {
      permissions: [...OWN_PERMISSIONS],
    });

    const button = await screen.findByRole('button', { name: 'Iniciar ejecución' });
    await user.dblClick(button);
    expect(await screen.findByRole('button', { name: 'Iniciando…' })).toBeDisabled();
    release();

    expect(await screen.findByText('La acción pasó a En ejecución.')).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByRole('form', { name: 'Registrar seguimiento' })).toBeInTheDocument();
    });
    expect(posts).toBe(1);
  });

  it('shows the server message when starting fails and keeps the button usable', async () => {
    const user = userEvent.setup();
    serveAction(BASE);
    server.use(
      http.post('*/improvement-actions/action-1/advance', () =>
        HttpResponse.json(
          { error: { code: 'CONFLICT', message: 'La acción de mejora ya fue iniciada.' } },
          { status: 409 },
        ),
      ),
    );

    renderWithProviders(<ImprovementActionDetailPage actionId="action-1" />, {
      permissions: [...OWN_PERMISSIONS],
    });

    await user.click(await screen.findByRole('button', { name: 'Iniciar ejecución' }));

    expect(await screen.findByText('La acción de mejora ya fue iniciada.')).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Iniciar ejecución' })).toBeEnabled();
    });
  });

  it('validates the follow-up form before sending anything', async () => {
    const user = userEvent.setup();
    let posts = 0;
    serveAction(STARTED);
    server.use(
      http.post('*/improvement-actions/action-1/follow-ups', () => {
        posts += 1;
        return HttpResponse.json(FOLLOW_UP, { status: 201 });
      }),
    );

    renderWithProviders(<ImprovementActionDetailPage actionId="action-1" />, {
      permissions: [...OWN_PERMISSIONS],
    });

    const form = within(await screen.findByRole('form', { name: 'Registrar seguimiento' }));
    await user.type(form.getByLabelText('Avance (%)'), '101');
    await user.type(form.getByLabelText('Enlace https de la evidencia 1'), 'http://example.com/a');
    await user.type(form.getByLabelText('Descripción de la evidencia 1'), 'Evidencia');
    await user.click(form.getByRole('button', { name: 'Registrar seguimiento' }));

    expect((await screen.findAllByRole('alert')).length).toBeGreaterThan(0);
    expect(posts).toBe(0);
  });

  it('registers a follow-up and reports it', async () => {
    const user = userEvent.setup();
    let current = STARTED;
    let body: unknown = null;
    server.use(
      http.get('*/improvement-actions/action-1', () => HttpResponse.json(current)),
      http.post('*/improvement-actions/action-1/follow-ups', async ({ request }) => {
        body = await request.json();
        current = { ...STARTED, followUps: [FOLLOW_UP] };
        return HttpResponse.json(FOLLOW_UP, { status: 201 });
      }),
    );

    renderWithProviders(<ImprovementActionDetailPage actionId="action-1" />, {
      permissions: [...OWN_PERMISSIONS],
    });

    const form = within(await screen.findByRole('form', { name: 'Registrar seguimiento' }));
    await user.type(form.getByLabelText('Avance (%)'), '40');
    await user.type(form.getByLabelText('Comentario'), 'Se actualizó el sílabo.');
    await user.type(
      form.getByLabelText('Enlace https de la evidencia 1'),
      'https://example.com/silabo',
    );
    await user.type(form.getByLabelText('Descripción de la evidencia 1'), 'Sílabo actualizado');
    await user.click(form.getByRole('button', { name: 'Registrar seguimiento' }));

    expect(await screen.findByText('Seguimiento registrado.')).toBeInTheDocument();
    expect(await screen.findByText('Historial de seguimiento (1)')).toBeInTheDocument();
    expect(body).toEqual({
      progressPercent: 40,
      comment: 'Se actualizó el sílabo.',
      evidences: [{ url: 'https://example.com/silabo', description: 'Sílabo actualizado' }],
    });
    await waitFor(() => {
      expect(
        within(screen.getByRole('form', { name: 'Registrar seguimiento' })).getByRole('button', {
          name: 'Registrar seguimiento',
        }),
      ).toBeEnabled();
    });
  });
});

const REPORT = {
  id: 'report-1',
  actionId: 'action-1',
  summary: 'Se actualizó el sílabo y se dictó el taller.',
  results: 'Cobertura del 100 % de las unidades.',
  evidences: [{ url: 'https://example.com/informe', description: 'Informe final' }],
  createdBy: 'user-1',
  createdAt: '2027-06-20T16:00:00.000Z',
};

const EVALUATION = {
  id: 'evaluation-1',
  actionId: 'action-1',
  assessment: 'El indicador del AG mejoró.',
  createdBy: 'user-2',
  createdAt: '2027-07-05T16:00:00.000Z',
};

const IMPLEMENTED: ImprovementActionDetailDto = {
  ...STARTED,
  status: 'IMPLEMENTED',
  report: REPORT,
};

const COMMITTEE_PERMISSIONS = [
  { code: 'accion_mejora.ver', scope: 'GLOBAL' },
  { code: 'accion_mejora.avanzar', scope: 'GLOBAL' },
] as const;

function withoutDetail(detail: ImprovementActionDetailDto) {
  const {
    responsible: _responsible,
    objectives: _objectives,
    attributes: _attributes,
    source: _source,
    followUps: _followUps,
    report: _report,
    impactEvaluation: _evaluation,
    ...action
  } = detail;
  return action;
}

describe('ImprovementActionDetailPage report and impact evaluation (HU-067, T-067-18)', () => {
  beforeEach(() => {
    servePermissions(OWN_PERMISSIONS);
  });

  it('shows the report form for an in progress action to the responsible', async () => {
    serveAction(STARTED);

    renderWithProviders(<ImprovementActionDetailPage actionId="action-1" />, {
      permissions: [...OWN_PERMISSIONS],
    });

    expect(await screen.findByRole('form', { name: 'Registrar informe' })).toBeInTheDocument();
    expect(screen.queryByRole('form', { name: 'Evaluar impacto' })).not.toBeInTheDocument();
  });

  it('hides the report form without the advance permission', async () => {
    serveAction(STARTED);
    servePermissions([{ code: 'accion_mejora.ver', scope: 'OWN' }]);

    renderWithProviders(<ImprovementActionDetailPage actionId="action-1" />, {
      permissions: [{ code: 'accion_mejora.ver', scope: 'OWN' }],
    });

    await screen.findByText('Acción AM-EPIS-01/2027');
    expect(screen.queryByRole('form', { name: 'Registrar informe' })).not.toBeInTheDocument();
  });

  it('validates the report form before sending anything', async () => {
    const user = userEvent.setup();
    let posts = 0;
    serveAction(STARTED);
    server.use(
      http.post('*/improvement-actions/action-1/report', () => {
        posts += 1;
        return HttpResponse.json({ report: REPORT, action: withoutDetail(IMPLEMENTED) });
      }),
    );

    renderWithProviders(<ImprovementActionDetailPage actionId="action-1" />, {
      permissions: [...OWN_PERMISSIONS],
    });

    const form = within(await screen.findByRole('form', { name: 'Registrar informe' }));
    await user.type(form.getByLabelText('Enlace https de la evidencia 1'), 'http://example.com/a');
    await user.click(form.getByRole('button', { name: 'Registrar informe' }));

    expect((await form.findAllByRole('alert')).length).toBeGreaterThan(0);
    expect(posts).toBe(0);
    await waitFor(() => {
      expect(form.getByRole('button', { name: 'Registrar informe' })).toBeEnabled();
    });
  });

  it('registers the report, reports it and shows the implemented action', async () => {
    const user = userEvent.setup();
    let current: ImprovementActionDetailDto = STARTED;
    let body: unknown = null;
    server.use(
      http.get('*/improvement-actions/action-1', () => HttpResponse.json(current)),
      http.post('*/improvement-actions/action-1/report', async ({ request }) => {
        body = await request.json();
        current = IMPLEMENTED;
        return HttpResponse.json(
          { report: REPORT, action: withoutDetail(IMPLEMENTED) },
          { status: 201 },
        );
      }),
    );

    renderWithProviders(<ImprovementActionDetailPage actionId="action-1" />, {
      permissions: [...OWN_PERMISSIONS],
    });

    const form = within(await screen.findByRole('form', { name: 'Registrar informe' }));
    await user.type(form.getByLabelText('Resumen de lo realizado'), REPORT.summary);
    await user.type(form.getByLabelText('Resultados obtenidos'), REPORT.results);
    await user.type(
      form.getByLabelText('Enlace https de la evidencia 1'),
      'https://example.com/informe',
    );
    await user.type(form.getByLabelText('Descripción de la evidencia 1'), 'Informe final');
    await user.click(form.getByRole('button', { name: 'Registrar informe' }));

    expect(
      await screen.findByText('Informe registrado: la acción pasó a Implementada.'),
    ).toBeInTheDocument();
    expect(await screen.findByRole('region', { name: 'Informe de la acción' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Informe final' })).toHaveAttribute(
      'href',
      'https://example.com/informe',
    );
    expect(body).toEqual({
      summary: REPORT.summary,
      results: REPORT.results,
      evidences: [{ url: 'https://example.com/informe', description: 'Informe final' }],
    });
    expect(screen.queryByRole('form', { name: 'Registrar informe' })).not.toBeInTheDocument();
  });

  it('sends a single report request on double click and ends stable', async () => {
    const user = userEvent.setup();
    let current: ImprovementActionDetailDto = STARTED;
    let posts = 0;
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    server.use(
      http.get('*/improvement-actions/action-1', () => HttpResponse.json(current)),
      http.post('*/improvement-actions/action-1/report', async () => {
        posts += 1;
        await gate;
        current = IMPLEMENTED;
        return HttpResponse.json(
          { report: REPORT, action: withoutDetail(IMPLEMENTED) },
          { status: 201 },
        );
      }),
    );

    renderWithProviders(<ImprovementActionDetailPage actionId="action-1" />, {
      permissions: [...OWN_PERMISSIONS],
    });

    const form = within(await screen.findByRole('form', { name: 'Registrar informe' }));
    await user.type(form.getByLabelText('Resumen de lo realizado'), REPORT.summary);
    await user.type(form.getByLabelText('Resultados obtenidos'), REPORT.results);
    await user.type(
      form.getByLabelText('Enlace https de la evidencia 1'),
      'https://example.com/informe',
    );
    await user.type(form.getByLabelText('Descripción de la evidencia 1'), 'Informe final');
    await user.dblClick(form.getByRole('button', { name: 'Registrar informe' }));

    expect(await form.findByRole('button', { name: 'Registrando…' })).toBeDisabled();
    release();

    expect(
      await screen.findByText('Informe registrado: la acción pasó a Implementada.'),
    ).toBeInTheDocument();
    expect(posts).toBe(1);
  });

  it('shows the server message when the report is rejected and keeps the form usable', async () => {
    const user = userEvent.setup();
    serveAction(STARTED);
    server.use(
      http.post('*/improvement-actions/action-1/report', () =>
        HttpResponse.json(
          {
            error: {
              code: 'CONFLICT',
              message: 'La acción de mejora ya tiene un informe registrado.',
            },
          },
          { status: 409 },
        ),
      ),
    );

    renderWithProviders(<ImprovementActionDetailPage actionId="action-1" />, {
      permissions: [...OWN_PERMISSIONS],
    });

    const form = within(await screen.findByRole('form', { name: 'Registrar informe' }));
    await user.type(form.getByLabelText('Resumen de lo realizado'), REPORT.summary);
    await user.type(form.getByLabelText('Resultados obtenidos'), REPORT.results);
    await user.type(
      form.getByLabelText('Enlace https de la evidencia 1'),
      'https://example.com/informe',
    );
    await user.type(form.getByLabelText('Descripción de la evidencia 1'), 'Informe final');
    await user.click(form.getByRole('button', { name: 'Registrar informe' }));

    expect(
      await form.findByText('La acción de mejora ya tiene un informe registrado.'),
    ).toBeInTheDocument();
    await waitFor(() => {
      expect(form.getByRole('button', { name: 'Registrar informe' })).toBeEnabled();
    });
  });

  it('shows the report and the evaluation form to the committee for an implemented action', async () => {
    serveAction(IMPLEMENTED);
    servePermissions(COMMITTEE_PERMISSIONS);

    renderWithProviders(<ImprovementActionDetailPage actionId="action-1" />, {
      permissions: [...COMMITTEE_PERMISSIONS],
    });

    expect(await screen.findByRole('region', { name: 'Informe de la acción' })).toBeInTheDocument();
    expect(screen.getByText(REPORT.summary)).toBeInTheDocument();
    expect(await screen.findByRole('form', { name: 'Evaluar impacto' })).toBeInTheDocument();
    expect(screen.queryByRole('form', { name: 'Registrar informe' })).not.toBeInTheDocument();
  });

  it('hides the evaluation form from the responsible with own scope', async () => {
    serveAction(IMPLEMENTED);

    renderWithProviders(<ImprovementActionDetailPage actionId="action-1" />, {
      permissions: [...OWN_PERMISSIONS],
    });

    await screen.findByRole('region', { name: 'Informe de la acción' });
    expect(screen.queryByRole('form', { name: 'Evaluar impacto' })).not.toBeInTheDocument();
  });

  it('evaluates the impact and shows the evaluation', async () => {
    const user = userEvent.setup();
    let current: ImprovementActionDetailDto = IMPLEMENTED;
    let body: unknown = null;
    servePermissions(COMMITTEE_PERMISSIONS);
    const EVALUATED: ImprovementActionDetailDto = {
      ...IMPLEMENTED,
      status: 'EVALUATED',
      impactEvaluation: EVALUATION,
    };
    server.use(
      http.get('*/improvement-actions/action-1', () => HttpResponse.json(current)),
      http.post('*/improvement-actions/action-1/impact-evaluation', async ({ request }) => {
        body = await request.json();
        current = EVALUATED;
        return HttpResponse.json(
          { evaluation: EVALUATION, action: withoutDetail(EVALUATED) },
          { status: 201 },
        );
      }),
    );

    renderWithProviders(<ImprovementActionDetailPage actionId="action-1" />, {
      permissions: [...COMMITTEE_PERMISSIONS],
    });

    const form = within(await screen.findByRole('form', { name: 'Evaluar impacto' }));
    await user.type(form.getByLabelText('Valoración del impacto'), EVALUATION.assessment);
    await user.click(form.getByRole('button', { name: 'Registrar evaluación' }));

    expect(
      await screen.findByText('Evaluación registrada: la acción pasó a Evaluada.'),
    ).toBeInTheDocument();
    expect(
      await screen.findByRole('region', { name: 'Evaluación del impacto' }),
    ).toBeInTheDocument();
    expect(body).toEqual({ assessment: EVALUATION.assessment });
    expect(screen.queryByRole('form', { name: 'Evaluar impacto' })).not.toBeInTheDocument();
  });

  it('sends a single evaluation request on double click and ends stable', async () => {
    const user = userEvent.setup();
    let current: ImprovementActionDetailDto = IMPLEMENTED;
    let posts = 0;
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    servePermissions(COMMITTEE_PERMISSIONS);
    const EVALUATED: ImprovementActionDetailDto = {
      ...IMPLEMENTED,
      status: 'EVALUATED',
      impactEvaluation: EVALUATION,
    };
    server.use(
      http.get('*/improvement-actions/action-1', () => HttpResponse.json(current)),
      http.post('*/improvement-actions/action-1/impact-evaluation', async () => {
        posts += 1;
        await gate;
        current = EVALUATED;
        return HttpResponse.json(
          { evaluation: EVALUATION, action: withoutDetail(EVALUATED) },
          { status: 201 },
        );
      }),
    );

    renderWithProviders(<ImprovementActionDetailPage actionId="action-1" />, {
      permissions: [...COMMITTEE_PERMISSIONS],
    });

    const form = within(await screen.findByRole('form', { name: 'Evaluar impacto' }));
    await user.type(form.getByLabelText('Valoración del impacto'), EVALUATION.assessment);
    await user.dblClick(form.getByRole('button', { name: 'Registrar evaluación' }));

    expect(await form.findByRole('button', { name: 'Registrando…' })).toBeDisabled();
    release();

    expect(
      await screen.findByText('Evaluación registrada: la acción pasó a Evaluada.'),
    ).toBeInTheDocument();
    expect(posts).toBe(1);
  });

  it('validates the evaluation form before sending anything', async () => {
    const user = userEvent.setup();
    let posts = 0;
    serveAction(IMPLEMENTED);
    servePermissions(COMMITTEE_PERMISSIONS);
    server.use(
      http.post('*/improvement-actions/action-1/impact-evaluation', () => {
        posts += 1;
        return HttpResponse.json({}, { status: 201 });
      }),
    );

    renderWithProviders(<ImprovementActionDetailPage actionId="action-1" />, {
      permissions: [...COMMITTEE_PERMISSIONS],
    });

    const form = within(await screen.findByRole('form', { name: 'Evaluar impacto' }));
    await user.click(form.getByRole('button', { name: 'Registrar evaluación' }));

    expect((await form.findAllByRole('alert')).length).toBeGreaterThan(0);
    expect(posts).toBe(0);
  });

  it('shows responsible, objectives, attributes and source result', async () => {
    serveAction(BASE);
    renderWithProviders(<ImprovementActionDetailPage actionId="action-1" />, {
      permissions: [{ code: 'accion_mejora.ver', scope: 'OWN' }],
    });

    const sourceSection = await screen.findByRole('region', { name: 'Resultado de origen' });
    expect(
      within(sourceSection).getByText(/AG-C01 · Conocimientos de ingeniería/),
    ).toBeInTheDocument();
    expect(within(sourceSection).getByText(/Semestre 2026-II/)).toBeInTheDocument();

    const detailsSection = screen.getByRole('region', { name: 'Datos de la acción' });
    expect(within(detailsSection).getByText('Mg. Elena Quispe Huamán')).toBeInTheDocument();
    expect(
      within(detailsSection).getByText(/OEP1 · Formar profesionales competentes en sistemas/),
    ).toBeInTheDocument();
    expect(
      within(detailsSection).getByText(/AG-C01 · Conocimientos de ingeniería/),
    ).toBeInTheDocument();
  });

  it('shows the signed origin minutes with number, state and link', async () => {
    servePermissions([...OWN_PERMISSIONS, { code: 'acta.ver', scope: 'GLOBAL' }]);
    serveAction({
      ...BASE,
      sourceType: 'MINUTES',
      attributeResultId: null,
      minutesId: 'min-2',
      source: {
        type: 'MINUTES',
        attributeResult: null,
        minutes: {
          id: 'min-2',
          sessionId: 'sess-2',
          number: 'AM-EPIS-02/2026',
          status: 'SIGNED',
          replacedByNumber: null,
        },
      },
    });
    renderWithProviders(<ImprovementActionDetailPage actionId="action-1" />, {
      permissions: [...OWN_PERMISSIONS, { code: 'acta.ver', scope: 'GLOBAL' }],
    });

    const sourceSection = await screen.findByRole('region', { name: 'Acta de origen' });
    expect(within(sourceSection).getByText('Acta AM-EPIS-02/2026')).toBeInTheDocument();
    expect(within(sourceSection).getByText('Firmada')).toBeInTheDocument();
    expect(within(sourceSection).getByRole('link', { name: 'Ver acta' })).toHaveAttribute(
      'href',
      '/sesiones/sess-2/acta',
    );
    expect(screen.queryByRole('region', { name: 'Resultado de origen' })).not.toBeInTheDocument();
  });

  it('shows an annulled origin minutes with a notice and keeps the data', async () => {
    servePermissions([...OWN_PERMISSIONS, { code: 'acta.ver', scope: 'GLOBAL' }]);
    serveAction({
      ...BASE,
      sourceType: 'MINUTES',
      attributeResultId: null,
      minutesId: 'min-1',
      source: {
        type: 'MINUTES',
        attributeResult: null,
        minutes: {
          id: 'min-1',
          sessionId: 'sess-1',
          number: 'AM-EPIS-01/2026',
          status: 'VOIDED',
          replacedByNumber: null,
        },
      },
    });
    renderWithProviders(<ImprovementActionDetailPage actionId="action-1" />, {
      permissions: [...OWN_PERMISSIONS, { code: 'acta.ver', scope: 'GLOBAL' }],
    });

    const sourceSection = await screen.findByRole('region', { name: 'Acta de origen' });
    expect(within(sourceSection).getByText('Acta AM-EPIS-01/2026')).toBeInTheDocument();
    expect(within(sourceSection).getByText('Anulada')).toBeInTheDocument();
    expect(
      within(sourceSection).getByText(
        'Esta acta está anulada; el origen se conserva como registro.',
      ),
    ).toBeInTheDocument();
    expect(
      within(sourceSection).getByRole('link', { name: 'Ver el acta vigente de la sesión' }),
    ).toBeInTheDocument();
  });

  it('shows the origin without a link when the user cannot view minutes', async () => {
    servePermissions([{ code: 'accion_mejora.ver', scope: 'OWN' }]);
    serveAction({
      ...BASE,
      sourceType: 'MINUTES',
      attributeResultId: null,
      minutesId: 'min-2',
      source: {
        type: 'MINUTES',
        attributeResult: null,
        minutes: {
          id: 'min-2',
          sessionId: 'sess-2',
          number: 'AM-EPIS-02/2026',
          status: 'SIGNED',
          replacedByNumber: null,
        },
      },
    });
    renderWithProviders(<ImprovementActionDetailPage actionId="action-1" />, {
      permissions: [{ code: 'accion_mejora.ver', scope: 'OWN' }],
    });

    const sourceSection = await screen.findByRole('region', { name: 'Acta de origen' });
    expect(within(sourceSection).getByText('Acta AM-EPIS-02/2026')).toBeInTheDocument();
    expect(within(sourceSection).queryByRole('link', { name: 'Ver acta' })).not.toBeInTheDocument();
  });

  it('shows a fallback notice when the origin minutes is missing', async () => {
    serveAction({
      ...BASE,
      sourceType: 'MINUTES',
      attributeResultId: null,
      minutesId: 'min-missing',
      source: {
        type: 'MINUTES',
        attributeResult: null,
        minutes: null,
      },
    });
    renderWithProviders(<ImprovementActionDetailPage actionId="action-1" />, {
      permissions: [{ code: 'accion_mejora.ver', scope: 'OWN' }],
    });

    const sourceSection = await screen.findByRole('region', { name: 'Acta de origen' });
    expect(
      within(sourceSection).getByText(
        'No se pudo mostrar el acta de origen, pero la acción sigue vinculada a ella.',
      ),
    ).toBeInTheDocument();
  });
});
