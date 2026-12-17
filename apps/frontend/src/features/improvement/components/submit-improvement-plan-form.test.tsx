import { screen } from '@testing-library/react';
import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { server } from '@/test/msw/server';
import { renderWithProviders } from '@/test/render';
import { SubmitImprovementPlanForm } from './submit-improvement-plan-form';

describe('SubmitImprovementPlanForm (HU-096, T-096-48)', () => {
  it('tells a president to register the resolution with a link', async () => {
    server.use(
      http.get('*/resolutions', () =>
        HttpResponse.json({ items: [], total: 0, totalPages: 0, page: 1, pageSize: 100 }),
      ),
    );

    renderWithProviders(
      <SubmitImprovementPlanForm planId="plan-1" onSubmitted={() => undefined} />,
      {
        permissions: [
          { code: 'plan_mejora.editar', scope: 'GLOBAL' },
          { code: 'resolucion.registrar', scope: 'GLOBAL' },
        ],
      },
    );

    expect(await screen.findByRole('note')).toHaveTextContent(
      'resolución de Plan de mejora en estado Registrada',
    );
    expect(await screen.findByRole('link', { name: /Regístrala en Resoluciones/ })).toHaveAttribute(
      'href',
      '/resoluciones',
    );
  });

  it('tells others to ask the president', async () => {
    server.use(
      http.get('*/resolutions', () =>
        HttpResponse.json({ items: [], total: 0, totalPages: 0, page: 1, pageSize: 100 }),
      ),
    );

    renderWithProviders(
      <SubmitImprovementPlanForm planId="plan-1" onSubmitted={() => undefined} />,
      {
        permissions: [{ code: 'plan_mejora.editar', scope: 'GLOBAL' }],
      },
    );

    expect(await screen.findByRole('note')).toHaveTextContent('Pídelo al Presidente del Comité.');
    expect(screen.queryByRole('link', { name: /Resoluciones/ })).not.toBeInTheDocument();
  });
});
