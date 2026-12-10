import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it, vi } from 'vitest';
import type { ImprovementPlanDetailDto, ResolutionDto } from '@sigoa/shared';
import { server } from '@/test/msw/server';
import { renderWithProviders } from '@/test/render';
import { ImprovementPlanDetailPage } from './improvement-plan-detail-page';

const DETAIL: ImprovementPlanDetailDto = {
  id: 'plan-1',
  programId: 'prog-1',
  year: 2027,
  status: 'DRAFT',
  resolutionId: null,
  submittedAt: null,
  approvedAt: null,
  actionCount: 1,
  createdAt: '2027-04-01T10:00:00.000Z',
  canClose: false,
  actions: [
    {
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
      planId: 'plan-1',
      startedAt: null,
      createdAt: '2027-03-10T15:00:00.000Z',
    },
  ],
};

const RESOLUTION: ResolutionDto = {
  id: 'res-1',
  type: 'IMPROVEMENT_PLAN',
  number: 'RD-PM-01/2027',
  issuedOn: '2027-04-02',
  status: 'REGISTERED',
  catalogVersionId: null,
  pdfFileId: null,
  approvedAt: null,
  approvedBy: null,
  createdAt: '2027-04-02T10:00:00.000Z',
  updatedAt: '2027-04-02T10:00:00.000Z',
};

describe('ImprovementPlanDetailPage (HU-065, T-065-19)', () => {
  it('renders plan actions and submits for approval with a registered resolution', async () => {
    const user = userEvent.setup();
    let currentDetail = DETAIL;

    server.use(
      http.get('*/me/permissions', () =>
        HttpResponse.json({
          permissions: [
            { code: 'plan_mejora.ver', scope: 'GLOBAL' },
            { code: 'plan_mejora.editar', scope: 'GLOBAL' },
          ],
        }),
      ),
      http.get('*/improvement-plans/plan-1', () => HttpResponse.json(currentDetail)),
      http.get('*/resolutions', () =>
        HttpResponse.json({
          items: [RESOLUTION],
          total: 1,
          totalPages: 1,
          page: 1,
          pageSize: 100,
        }),
      ),
      http.post('*/improvement-plans/plan-1/approval', () => {
        currentDetail = {
          ...DETAIL,
          status: 'PENDING_APPROVAL',
          resolutionId: 'res-1',
          submittedAt: '2027-04-05T12:00:00.000Z',
        };
        return HttpResponse.json({
          id: 'plan-1',
          programId: 'prog-1',
          year: 2027,
          status: 'PENDING_APPROVAL',
          resolutionId: 'res-1',
          submittedAt: '2027-04-05T12:00:00.000Z',
          approvedAt: null,
          actionCount: 1,
          createdAt: '2027-04-01T10:00:00.000Z',
        });
      }),
    );

    renderWithProviders(<ImprovementPlanDetailPage planId="plan-1" />, {
      permissions: [
        { code: 'plan_mejora.ver', scope: 'GLOBAL' },
        { code: 'plan_mejora.editar', scope: 'GLOBAL' },
      ],
    });

    expect(await screen.findByText('Plan de mejora 2027')).toBeInTheDocument();
    expect(screen.getByText('AM-EPIS-01/2027')).toBeInTheDocument();

    const select = await screen.findByLabelText('Resolución de Plan de mejora');
    await screen.findByRole('option', { name: /RD-PM-01\/2027/ });
    await user.selectOptions(select, 'res-1');
    await user.click(screen.getByRole('button', { name: 'Enviar a aprobación' }));

    await waitFor(() => {
      expect(screen.getByText('Plan de mejora enviado a aprobación.')).toBeInTheDocument();
    });
  });

  it('hides submit form without plan_mejora.editar', async () => {
    server.use(http.get('*/improvement-plans/plan-1', () => HttpResponse.json(DETAIL)));

    renderWithProviders(<ImprovementPlanDetailPage planId="plan-1" />, {
      permissions: [{ code: 'plan_mejora.ver', scope: 'GLOBAL' }],
    });

    expect(await screen.findByText('Plan de mejora 2027')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Enviar a aprobación' })).not.toBeInTheDocument();
  });

  it('shows the plan can be closed when every action is evaluated', async () => {
    server.use(
      http.get('*/improvement-plans/plan-1', () =>
        HttpResponse.json({ ...DETAIL, status: 'IN_FOLLOW_UP', canClose: true }),
      ),
    );

    renderWithProviders(<ImprovementPlanDetailPage planId="plan-1" />, {
      permissions: [{ code: 'plan_mejora.ver', scope: 'GLOBAL' }],
    });

    expect(
      await screen.findByText(
        'Todas las acciones están evaluadas: el plan de mejora puede cerrarse.',
      ),
    ).toBeInTheDocument();
  });

  it('does not say the plan can be closed while an action is pending', async () => {
    server.use(
      http.get('*/improvement-plans/plan-1', () =>
        HttpResponse.json({ ...DETAIL, status: 'IN_FOLLOW_UP', canClose: false }),
      ),
    );

    renderWithProviders(<ImprovementPlanDetailPage planId="plan-1" />, {
      permissions: [{ code: 'plan_mejora.ver', scope: 'GLOBAL' }],
    });

    expect(await screen.findByText('Plan de mejora 2027')).toBeInTheDocument();
    expect(screen.queryByText(/puede cerrarse/)).not.toBeInTheDocument();
  });

  describe('annex 4 download (HU-068, T-068-09)', () => {
    const DOWNLOAD_PERMISSIONS = [
      { code: 'plan_mejora.ver', scope: 'GLOBAL' as const },
      { code: 'documento.descargar', scope: 'GLOBAL' as const },
    ];

    const permissionsHandler = () =>
      http.get('*/me/permissions', () => HttpResponse.json({ permissions: DOWNLOAD_PERMISSIONS }));

    function mockUrlApis() {
      return {
        create: vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock'),
        revoke: vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {}),
      };
    }

    it('downloads the pdf once and disables the button while it is generated', async () => {
      const user = userEvent.setup();
      const urls = mockUrlApis();
      let pdfCalls = 0;
      let release!: () => void;
      const gate = new Promise<void>((resolve) => {
        release = resolve;
      });
      server.use(
        permissionsHandler(),
        http.get('*/improvement-plans/plan-1', () => HttpResponse.json(DETAIL)),
        http.get('*/improvement-plans/plan-1/annex-4/pdf', async () => {
          pdfCalls += 1;
          await gate;
          return new HttpResponse('%PDF-1.4', {
            status: 200,
            headers: {
              'Content-Type': 'application/pdf',
              'Content-Disposition': 'attachment; filename="fo-04-plan-mejora-2027-v1.pdf"',
            },
          });
        }),
      );

      renderWithProviders(<ImprovementPlanDetailPage planId="plan-1" />, {
        permissions: DOWNLOAD_PERMISSIONS,
      });

      const button = await screen.findByRole('button', { name: 'Descargar Anexo 4' });
      await user.click(button);
      await waitFor(() => expect(button).toBeDisabled());
      expect(button).toHaveTextContent('Generando PDF…');
      await user.click(button);
      expect(pdfCalls).toBe(1);

      release();
      await waitFor(() => expect(button).toBeEnabled());
      await waitFor(() => expect(urls.create).toHaveBeenCalledTimes(1));
      expect(button).toHaveTextContent('Descargar Anexo 4');
      urls.create.mockRestore();
      urls.revoke.mockRestore();
    });

    it('shows the server error without losing the plan', async () => {
      const user = userEvent.setup();
      server.use(
        permissionsHandler(),
        http.get('*/improvement-plans/plan-1', () => HttpResponse.json(DETAIL)),
        http.get('*/improvement-plans/plan-1/annex-4/pdf', () =>
          HttpResponse.json(
            { error: { code: 'CONFLICT', message: 'La plantilla del Anexo 4 no está publicada.' } },
            { status: 409 },
          ),
        ),
      );

      renderWithProviders(<ImprovementPlanDetailPage planId="plan-1" />, {
        permissions: DOWNLOAD_PERMISSIONS,
      });

      const button = await screen.findByRole('button', { name: 'Descargar Anexo 4' });
      await user.click(button);

      expect(await screen.findByRole('alert')).toHaveTextContent(
        'La plantilla del Anexo 4 no está publicada.',
      );
      await waitFor(() => expect(button).toBeEnabled());
      expect(screen.getByText('Plan de mejora 2027')).toBeInTheDocument();
    });

    it('hides the button without documento.descargar', async () => {
      server.use(http.get('*/improvement-plans/plan-1', () => HttpResponse.json(DETAIL)));

      renderWithProviders(<ImprovementPlanDetailPage planId="plan-1" />, {
        permissions: [{ code: 'plan_mejora.ver', scope: 'GLOBAL' }],
      });

      expect(await screen.findByText('Plan de mejora 2027')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Descargar Anexo 4' })).not.toBeInTheDocument();
    });
  });
});
