import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it, vi } from 'vitest';
import type { ImprovementActionDto, ImprovementPlanDto } from '@sigoa/shared';
import { server } from '@/test/msw/server';
import { renderWithProviders } from '@/test/render';
import { CreateImprovementPlanForm } from './create-improvement-plan-form';

const ACTION_1: ImprovementActionDto = {
  id: 'action-1',
  code: 'AM-EPIS-01/2027',
  year: 2027,
  sequence: 1,
  sourceType: 'ATTRIBUTE_RESULT',
  attributeResultId: 'res-1',
  minutesId: null,
  name: 'Reforzar bases de datos',
  description: 'Actualizar sílabo',
  attributeIds: ['ag-1'],
  objectiveIds: ['oe-1'],
  deadline: '2027-06-30',
  resources: 'Laboratorio',
  goals: 'Subir al 70 %',
  responsibleMemberId: 'member-1',
  status: 'IDENTIFIED',
  planId: null,
  startedAt: null,
  createdAt: '2027-03-10T15:00:00.000Z',
};

const CREATED_PLAN: ImprovementPlanDto = {
  id: 'plan-1',
  programId: 'prog-1',
  year: 2027,
  status: 'DRAFT',
  resolutionId: null,
  submittedAt: null,
  approvedAt: null,
  actionCount: 1,
  createdAt: '2027-04-01T10:00:00.000Z',
};

describe('CreateImprovementPlanForm (HU-065, T-065-19)', () => {
  it('validates empty selection and creates a draft plan on submit', async () => {
    const user = userEvent.setup();
    const onCreated = vi.fn();

    server.use(
      http.get('*/improvement-actions', () =>
        HttpResponse.json({ items: [ACTION_1], total: 1, page: 1, pageSize: 100 }),
      ),
      http.post('*/improvement-plans', () => HttpResponse.json(CREATED_PLAN, { status: 201 })),
    );

    renderWithProviders(<CreateImprovementPlanForm onCancel={vi.fn()} onCreated={onCreated} />, {
      withRouter: false,
    });

    const checkbox = await screen.findByRole('checkbox', {
      name: /Acción de mejora AM-EPIS-01\/2027/i,
    });
    await user.click(screen.getByRole('button', { name: 'Crear plan' }));
    expect(await screen.findByText('Indica al menos una acción de mejora')).toBeInTheDocument();

    await user.click(checkbox);
    await user.click(screen.getByRole('button', { name: 'Crear plan' }));

    await waitFor(() => {
      expect(onCreated).toHaveBeenCalledWith(CREATED_PLAN);
    });
  });

  it('shows server conflict error', async () => {
    const user = userEvent.setup();

    server.use(
      http.get('*/improvement-actions', () =>
        HttpResponse.json({ items: [ACTION_1], total: 1, page: 1, pageSize: 100 }),
      ),
      http.post('*/improvement-plans', () =>
        HttpResponse.json(
          { error: { code: 'CONFLICT', message: 'Ya existe un plan para ese año.' } },
          { status: 409 },
        ),
      ),
    );

    renderWithProviders(<CreateImprovementPlanForm onCancel={vi.fn()} onCreated={vi.fn()} />, {
      withRouter: false,
    });

    const checkbox = await screen.findByRole('checkbox', {
      name: /Acción de mejora AM-EPIS-01\/2027/i,
    });
    await user.click(checkbox);
    await user.click(screen.getByRole('button', { name: 'Crear plan' }));

    expect(await screen.findByText('Ya existe un plan para ese año.')).toBeInTheDocument();
  });

  it('sends a single request on double click', async () => {
    const user = userEvent.setup();
    const onCreated = vi.fn();
    let requestCount = 0;
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });

    server.use(
      http.get('*/improvement-actions', () =>
        HttpResponse.json({ items: [ACTION_1], total: 1, page: 1, pageSize: 100 }),
      ),
      http.post('*/improvement-plans', async () => {
        requestCount += 1;
        await gate;
        return HttpResponse.json(CREATED_PLAN, { status: 201 });
      }),
    );

    renderWithProviders(<CreateImprovementPlanForm onCancel={vi.fn()} onCreated={onCreated} />, {
      withRouter: false,
    });

    const checkbox = await screen.findByRole('checkbox', {
      name: /Acción de mejora AM-EPIS-01\/2027/i,
    });
    await user.click(checkbox);

    await user.dblClick(screen.getByRole('button', { name: 'Crear plan' }));

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Creando…' })).toBeDisabled();
    });
    expect(requestCount).toBe(1);

    release();

    await waitFor(() => {
      expect(onCreated).toHaveBeenCalledTimes(1);
    });
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Crear plan' })).toBeEnabled();
    });
  });
});
