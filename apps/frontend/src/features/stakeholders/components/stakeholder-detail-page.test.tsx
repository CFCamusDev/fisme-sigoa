import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { describe, expect, it, vi } from 'vitest';
import type { StakeholderDto, StakeholderHistoryResponse } from '@sigoa/shared';
import { server } from '@/test/msw/server';
import { renderWithProviders } from '@/test/render';
import { PERSON_STAKEHOLDER, VOIDED_STAKEHOLDER } from '../test/stakeholders-fixtures';
import { StakeholderDetailPage } from './stakeholder-detail-page';

const VIEW_PERMS = [{ code: 'constituyente.ver', scope: 'GLOBAL' as const }];

function makeHistory(
  stakeholder: StakeholderDto,
  years: StakeholderHistoryResponse['years'] = [],
): StakeholderHistoryResponse {
  return { stakeholder, years };
}

const YEAR_2027: StakeholderHistoryResponse['years'][number] = {
  year: 2027,
  lists: [
    {
      listId: 'lst-2027',
      type: 'GRADUATE',
      studyPlanNumber: '2024-II',
      version: 'v1',
      position: 'Ingeniera',
    },
  ],
  sessions: [
    {
      sessionId: 'ses-2027',
      sessionDate: '2027-04-02',
      startTime: '11:00',
      modality: 'VIRTUAL',
      stakeholderType: 'GRADUATE',
      position: null,
    },
  ],
  surveys: [
    {
      surveyId: 'sur-2027',
      title: 'Encuesta de graduados 2027',
      sessionId: 'ses-2027',
      sessionDate: '2027-04-02',
      submittedAt: '2027-04-03T15:00:00.000Z',
      channel: 'INVITATION',
    },
  ],
  minutes: [
    {
      minutesId: 'min-2027',
      number: 'AM-EPIS-01/2027',
      sessionId: 'ses-2027',
      sessionDate: '2027-04-02',
      status: 'SIGNED',
    },
  ],
};

const YEAR_2026: StakeholderHistoryResponse['years'][number] = {
  year: 2026,
  lists: [
    { listId: 'lst-2026', type: 'GRADUATE', studyPlanNumber: null, version: null, position: null },
  ],
  sessions: [],
  surveys: [],
  minutes: [],
};

const HISTORY_URL = '*/stakeholders/stk-person-1/history';

function renderPage(onBack?: () => void) {
  return renderWithProviders(
    <StakeholderDetailPage stakeholderId="stk-person-1" onBack={onBack} />,
    { withRouter: false, permissions: VIEW_PERMS },
  );
}

describe('StakeholderDetailPage (HU-024, T-024-09, CA1)', () => {
  it('shows a loading state and then lists, sessions, surveys and minutes per year', async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    server.use(
      http.get(HISTORY_URL, async () => {
        await gate;
        return HttpResponse.json(makeHistory(PERSON_STAKEHOLDER, [YEAR_2027, YEAR_2026]));
      }),
    );

    renderPage();
    expect(screen.getByRole('status')).toHaveTextContent(/cargando ficha del constituyente/i);
    release();

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Ana Lucia Torres' }),
    ).toBeInTheDocument();
    expect(screen.getByText('DNI 45678912')).toBeInTheDocument();
    expect(screen.getByText('ana.torres@example.com')).toBeInTheDocument();

    const years = screen
      .getAllByRole('heading', { level: 2 })
      .map((heading) => heading.textContent);
    expect(years).toEqual(['Datos del constituyente', '2027', '2026']);

    const section2027 = screen.getByRole('region', { name: '2027' });
    expect(within(section2027).getByText(/Plan de estudios 2024-II/)).toBeInTheDocument();
    expect(within(section2027).getByText(/02\/04\/2027 · 11:00/)).toBeInTheDocument();
    expect(within(section2027).getByText('Encuesta de graduados 2027')).toBeInTheDocument();
    expect(within(section2027).getByText(/Respondida el 03\/04\/2027/)).toBeInTheDocument();
    expect(within(section2027).getByText('Acta AM-EPIS-01/2027')).toBeInTheDocument();
    expect(within(section2027).getByText('Firmada')).toBeInTheDocument();

    const section2026 = screen.getByRole('region', { name: '2026' });
    expect(within(section2026).getByText('Sin sesiones con asistencia en este año.')).toBeVisible();
    expect(within(section2026).getByText('Sin encuestas respondidas en este año.')).toBeVisible();
    expect(within(section2026).getByText('Sin actas en este año.')).toBeVisible();
  });

  it('shows an empty state when the stakeholder has no participation', async () => {
    server.use(http.get(HISTORY_URL, () => HttpResponse.json(makeHistory(PERSON_STAKEHOLDER))));

    renderPage();

    expect(await screen.findByText('Aún no participó en ningún proceso')).toBeInTheDocument();
  });

  it('shows the void reason and status of a voided stakeholder', async () => {
    server.use(
      http.get(HISTORY_URL, () => HttpResponse.json(makeHistory(VOIDED_STAKEHOLDER, [YEAR_2026]))),
    );

    renderPage();

    expect(await screen.findByText('Anulado')).toBeInTheDocument();
    expect(
      screen.getByText(/Constituyente dado de baja por solicitud expresa/),
    ).toBeInTheDocument();
    expect(screen.getByRole('region', { name: '2026' })).toBeInTheDocument();
  });

  it('shows an error for an unknown stakeholder and recovers on retry', async () => {
    const user = userEvent.setup();
    let calls = 0;
    server.use(
      http.get(HISTORY_URL, () => {
        calls += 1;
        if (calls === 1) {
          return HttpResponse.json(
            {
              error: { code: 'NOT_FOUND', message: 'No se encontró el constituyente solicitado.' },
            },
            { status: 404 },
          );
        }
        return HttpResponse.json(makeHistory(PERSON_STAKEHOLDER));
      }),
    );

    renderPage();

    expect(await screen.findByRole('alert')).toHaveTextContent(/ya no existe/i);

    await user.click(screen.getByRole('button', { name: /reintentar/i }));

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Ana Lucia Torres' }),
    ).toBeInTheDocument();
    expect(calls).toBe(2);
  });

  it('calls onBack from the back button', async () => {
    const user = userEvent.setup();
    const onBack = vi.fn();
    server.use(http.get(HISTORY_URL, () => HttpResponse.json(makeHistory(PERSON_STAKEHOLDER))));

    renderPage(onBack);
    const back = await screen.findByRole('button', { name: /volver a constituyentes/i });
    await user.click(back);

    await waitFor(() => expect(onBack).toHaveBeenCalledTimes(1));
  });
});
