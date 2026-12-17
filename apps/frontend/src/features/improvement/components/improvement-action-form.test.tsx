import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type {
  RegisterImprovementActionRequestDto,
  RegisterImprovementActionResponseDto,
} from '@sigoa/shared';
import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { buildBelowTargetItem, buildBelowTargetResponse } from '@/test/attribute-results-fixtures';
import { buildCatalogVersionDetail, buildCatalogVersionsResponse } from '@/test/catalog-fixtures';
import { server } from '@/test/msw/server';
import { renderWithProviders } from '@/test/render';
import { ImprovementActionPage } from './improvement-action-page';

const PERMISSIONS = [{ code: 'accion_mejora.editar', scope: 'GLOBAL' as const }];
const PREFILL = { attributeResultId: 'result-1', attributeId: 'ag-1', semester: '2026-I' };

const COMMITTEE = {
  committee: {
    id: 'committee-1',
    periodStart: '2026-01-01',
    periodEnd: '2030-12-31',
    isCurrent: true,
    members: [
      {
        id: 'member-1',
        fullName: 'Ana Paredes',
        degree: 'Dra.',
        position: 'PRESIDENT',
        userId: null,
        linkedUserName: null,
      },
    ],
  },
  actorMembership: null,
  alerts: [],
};

const CREATED: RegisterImprovementActionResponseDto = {
  id: 'action-1',
  code: 'AM-EPIS-01/2027',
  year: 2027,
  sequence: 1,
  sourceType: 'ATTRIBUTE_RESULT',
  attributeResultId: 'result-1',
  minutesId: null,
  name: 'Reforzar bases de datos',
  description: 'Actualizar el sílabo',
  attributeIds: ['ag-1', 'ag-2'],
  objectiveIds: ['oe-1'],
  deadline: '2099-06-30',
  resources: 'Laboratorio',
  goals: 'Llegar al 70 %',
  responsibleMemberId: 'member-1',
  status: 'IDENTIFIED',
  planId: null,
  startedAt: null,
  createdAt: '2027-03-10T15:00:00.000Z',
};

interface Recorder {
  readonly bodies: RegisterImprovementActionRequestDto[];
}

function useHandlers(
  options: { committee?: unknown; post?: () => Promise<Response> | Response } = {},
) {
  const recorder: Recorder = { bodies: [] };
  server.use(
    http.get('*/quality-committees/current', () =>
      HttpResponse.json(options.committee ?? COMMITTEE),
    ),
    http.get('*/catalog-versions', () => HttpResponse.json(buildCatalogVersionsResponse())),
    http.get('*/catalog-versions/cv-1', () =>
      HttpResponse.json(
        buildCatalogVersionDetail({ version: { id: 'cv-1', number: 1, status: 'APPROVED' } }),
      ),
    ),
    http.get('*/results/graduate-attributes/below-target', () =>
      HttpResponse.json(buildBelowTargetResponse({ items: [buildBelowTargetItem()] })),
    ),
    http.post('*/improvement-actions', async ({ request }) => {
      recorder.bodies.push((await request.json()) as RegisterImprovementActionRequestDto);
      return options.post ? options.post() : HttpResponse.json(CREATED, { status: 201 });
    }),
  );
  return recorder;
}

function renderPage(prefill: Partial<typeof PREFILL> | undefined = PREFILL) {
  return renderWithProviders(<ImprovementActionPage prefill={prefill} />, {
    permissions: PERMISSIONS,
  });
}

async function fillValidForm(user: ReturnType<typeof userEvent.setup>) {
  await user.type(await screen.findByLabelText('Nombre de la acción'), 'Reforzar bases de datos');
  await user.type(screen.getByLabelText('Descripción'), 'Actualizar el sílabo');
  await user.click(screen.getByRole('checkbox', { name: /AG-C02/ }));
  await user.click(screen.getByRole('checkbox', { name: /OEP1/ }));
  await user.type(screen.getByLabelText('Plazo'), '2099-06-30');
  await user.selectOptions(screen.getByLabelText('Responsable'), 'member-1');
  await user.type(screen.getByLabelText('Recursos'), 'Laboratorio');
  await user.type(screen.getByLabelText('Metas'), 'Llegar al 70 %');
}

describe('ImprovementActionForm (HU-064, T-064-18)', () => {
  it('shows the source result summary and preselects the attribute of the result', async () => {
    useHandlers();

    renderPage();

    const summary = await screen.findByRole('region', { name: 'Resultado de origen' });
    expect(await within(summary).findByText(/AG-C01 · Análisis de problemas/)).toBeInTheDocument();
    expect(within(summary).getByText(/65 % frente a una meta de 70 %/)).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: /AG-C01/ })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: /AG-C02/ })).not.toBeChecked();
  });

  it('submits attributes, objectives, deadline, resources, goals and responsible', async () => {
    const user = userEvent.setup();
    const recorder = useHandlers();
    renderPage();

    await fillValidForm(user);
    await user.click(screen.getByRole('button', { name: 'Registrar acción' }));

    expect(await screen.findByText('Acción de mejora registrada')).toBeInTheDocument();
    expect(screen.getByText('AM-EPIS-01/2027')).toBeInTheDocument();
    expect(recorder.bodies).toEqual([
      {
        sourceType: 'ATTRIBUTE_RESULT',
        attributeResultId: 'result-1',
        name: 'Reforzar bases de datos',
        description: 'Actualizar el sílabo',
        attributeIds: ['ag-1', 'ag-2'],
        objectiveIds: ['oe-1'],
        deadline: '2099-06-30',
        resources: 'Laboratorio',
        goals: 'Llegar al 70 %',
        responsibleMemberId: 'member-1',
      },
    ]);
    expect(screen.getByRole('link', { name: 'Volver a Resultados por AG' })).toHaveAttribute(
      'href',
      '/resultados',
    );
  });

  it('sends a single request on double click', async () => {
    const user = userEvent.setup();
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const recorder = useHandlers({
      post: async () => {
        await gate;
        return HttpResponse.json(CREATED, { status: 201 });
      },
    });
    renderPage();
    await fillValidForm(user);

    await user.dblClick(screen.getByRole('button', { name: 'Registrar acción' }));

    expect(await screen.findByRole('button', { name: 'Registrando…' })).toBeDisabled();
    release();
    expect(await screen.findByText('Acción de mejora registrada')).toBeInTheDocument();
    expect(recorder.bodies).toHaveLength(1);
  });

  it('shows the validation messages and sends nothing when the form is empty', async () => {
    const user = userEvent.setup();
    const recorder = useHandlers();
    renderPage();

    await user.click(await screen.findByRole('button', { name: 'Registrar acción' }));

    expect(await screen.findByText('Indica el nombre')).toBeInTheDocument();
    expect(screen.getByText('Indica al menos un Objetivo Educacional')).toBeInTheDocument();
    expect(screen.getByText('Indica el responsable')).toBeInTheDocument();
    expect(screen.getByText('Indica las metas')).toBeInTheDocument();
    expect(recorder.bodies).toHaveLength(0);
  });

  it('shows the server message and lets the user retry when the registration is rejected', async () => {
    const user = userEvent.setup();
    useHandlers({
      post: () =>
        HttpResponse.json(
          {
            error: {
              code: 'NOT_FOUND',
              message:
                'El responsable indicado no es miembro del Comité de Calidad vigente del programa.',
            },
          },
          { status: 404 },
        ),
    });
    renderPage();
    await fillValidForm(user);

    await user.click(screen.getByRole('button', { name: 'Registrar acción' }));

    expect(
      await screen.findByText(/no es miembro del Comité de Calidad vigente/),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Registrar acción' })).toBeEnabled(),
    );
  });

  it('asks for the origin when the page is opened without a result', async () => {
    useHandlers();

    renderPage({});

    expect(await screen.findByText('Falta el resultado de origen')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ir a Resultados por AG' })).toHaveAttribute(
      'href',
      '/resultados',
    );
    expect(screen.queryByRole('button', { name: 'Registrar acción' })).not.toBeInTheDocument();
  });

  it('explains that there is no committee in force to assign a responsible', async () => {
    useHandlers({ committee: { committee: null, actorMembership: null, alerts: [] } });

    renderPage();

    expect(await screen.findByText(/No se puede registrar todavía/)).toBeInTheDocument();
    expect(
      screen.getByText(/el Comité de Calidad vigente debe tener miembros/i),
    ).toBeInTheDocument();
  });
});
