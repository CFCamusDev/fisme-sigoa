import { screen, waitFor } from '@testing-library/react';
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
        const { followUps: _followUps, ...action } = STARTED;
        return HttpResponse.json(action);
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

    await screen.findByRole('form', { name: 'Registrar seguimiento' });
    await user.type(screen.getByLabelText('Avance (%)'), '101');
    await user.type(
      screen.getByLabelText('Enlace https de la evidencia 1'),
      'http://example.com/a',
    );
    await user.type(screen.getByLabelText('Descripción de la evidencia 1'), 'Evidencia');
    await user.click(screen.getByRole('button', { name: 'Registrar seguimiento' }));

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

    await screen.findByRole('form', { name: 'Registrar seguimiento' });
    await user.type(screen.getByLabelText('Avance (%)'), '40');
    await user.type(screen.getByLabelText('Comentario'), 'Se actualizó el sílabo.');
    await user.type(
      screen.getByLabelText('Enlace https de la evidencia 1'),
      'https://example.com/silabo',
    );
    await user.type(screen.getByLabelText('Descripción de la evidencia 1'), 'Sílabo actualizado');
    await user.click(screen.getByRole('button', { name: 'Registrar seguimiento' }));

    expect(await screen.findByText('Seguimiento registrado.')).toBeInTheDocument();
    expect(await screen.findByText('Historial de seguimiento (1)')).toBeInTheDocument();
    expect(body).toEqual({
      progressPercent: 40,
      comment: 'Se actualizó el sílabo.',
      evidences: [{ url: 'https://example.com/silabo', description: 'Sílabo actualizado' }],
    });
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Registrar seguimiento' })).toBeEnabled();
    });
  });
});
