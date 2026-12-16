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
  hasLinkedImprovementPlan: false,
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
    expect(screen.getByRole('columnheader', { name: 'Acción de mejora' })).toBeInTheDocument();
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
        'Todas las acciones están evaluadas. Quien tenga permiso para editar planes ya puede cerrarlo.',
      ),
    ).toBeInTheDocument();
  });

  it('does not promise a button without permission', async () => {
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
        'Todas las acciones están evaluadas. Quien tenga permiso para editar planes ya puede cerrarlo.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cerrar plan' })).not.toBeInTheDocument();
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

  describe('close plan (HU-096, T-096-13)', () => {
    const EDIT_PERMISSIONS = [
      { code: 'plan_mejora.ver', scope: 'GLOBAL' as const },
      { code: 'plan_mejora.editar', scope: 'GLOBAL' as const },
    ];

    it('shows the close button only with permission and in follow-up', async () => {
      server.use(
        http.get('*/improvement-plans/plan-1', () =>
          HttpResponse.json({
            ...DETAIL,
            status: 'IN_FOLLOW_UP',
            canClose: true,
            actions: [{ ...DETAIL.actions[0]!, status: 'EVALUATED' }],
          }),
        ),
      );

      const first = renderWithProviders(<ImprovementPlanDetailPage planId="plan-1" />, {
        permissions: [{ code: 'plan_mejora.ver', scope: 'GLOBAL' }],
      });
      await screen.findByText('Plan de mejora 2027');
      expect(screen.queryByRole('button', { name: 'Cerrar plan' })).not.toBeInTheDocument();
      first.unmount();

      renderWithProviders(<ImprovementPlanDetailPage planId="plan-1" />, {
        permissions: EDIT_PERMISSIONS,
      });
      expect(await screen.findByRole('button', { name: 'Cerrar plan' })).toBeEnabled();
    });

    it('disables the button and says how many actions are missing', async () => {
      server.use(
        http.get('*/improvement-plans/plan-1', () =>
          HttpResponse.json({
            ...DETAIL,
            status: 'IN_FOLLOW_UP',
            canClose: false,
            actions: [
              { ...DETAIL.actions[0]!, id: 'a-1', status: 'EVALUATED' },
              { ...DETAIL.actions[0]!, id: 'a-2', status: 'IN_PROGRESS' },
              { ...DETAIL.actions[0]!, id: 'a-3', status: 'IMPLEMENTED' },
            ],
          }),
        ),
      );

      renderWithProviders(<ImprovementPlanDetailPage planId="plan-1" />, {
        permissions: EDIT_PERMISSIONS,
      });

      const button = await screen.findByRole('button', { name: 'Cerrar plan' });
      expect(button).toBeDisabled();
      expect(screen.getByText('Faltan 2 acciones por evaluar')).toBeInTheDocument();
    });

    it('closes after confirming and shows the closed state', async () => {
      const user = userEvent.setup({ delay: null });
      let currentStatus: 'IN_FOLLOW_UP' | 'CLOSED' = 'IN_FOLLOW_UP';
      server.use(
        http.get('*/improvement-plans/plan-1', () =>
          HttpResponse.json({
            ...DETAIL,
            status: currentStatus,
            canClose: currentStatus === 'IN_FOLLOW_UP',
            actions: [{ ...DETAIL.actions[0]!, status: 'EVALUATED' }],
          }),
        ),
        http.post('*/improvement-plans/plan-1/close', () => {
          currentStatus = 'CLOSED';
          return HttpResponse.json({
            id: 'plan-1',
            programId: 'prog-1',
            year: 2027,
            status: 'CLOSED',
            resolutionId: 'res-1',
            submittedAt: '2027-04-05T12:00:00.000Z',
            approvedAt: '2027-04-06T12:00:00.000Z',
            actionCount: 1,
            createdAt: '2027-04-01T10:00:00.000Z',
          });
        }),
      );

      renderWithProviders(<ImprovementPlanDetailPage planId="plan-1" />, {
        permissions: EDIT_PERMISSIONS,
      });

      await user.click(await screen.findByRole('button', { name: 'Cerrar plan' }));
      expect(await screen.findByText(/Cerrar el plan de mejora 2027/)).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Confirmar' }));

      expect(await screen.findByText('Plan de mejora cerrado.')).toBeInTheDocument();
      expect(await screen.findByText('Cerrado')).toBeInTheDocument();
    });

    it('renders a closed plan read-only', async () => {
      server.use(
        http.get('*/improvement-plans/plan-1', () =>
          HttpResponse.json({
            ...DETAIL,
            status: 'CLOSED',
            canClose: false,
            actions: [{ ...DETAIL.actions[0]!, status: 'EVALUATED' }],
          }),
        ),
      );

      renderWithProviders(<ImprovementPlanDetailPage planId="plan-1" />, {
        permissions: EDIT_PERMISSIONS,
      });

      expect(await screen.findByText('Cerrado')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Cerrar plan' })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Enviar a aprobación' })).not.toBeInTheDocument();
    });

    it('renders plain code for users without view permission', async () => {
      server.use(http.get('*/improvement-plans/plan-1', () => HttpResponse.json(DETAIL)));

      renderWithProviders(<ImprovementPlanDetailPage planId="plan-1" />, {
        permissions: [
          { code: 'plan_mejora.ver', scope: 'GLOBAL' },
          { code: 'accion_mejora.ver', scope: 'OWN' },
        ],
      });

      expect(await screen.findByText('AM-EPIS-01/2027')).toBeInTheDocument();
      expect(screen.queryByRole('link', { name: 'AM-EPIS-01/2027' })).not.toBeInTheDocument();
    });

    it('keeps the link for users with permission', async () => {
      server.use(http.get('*/improvement-plans/plan-1', () => HttpResponse.json(DETAIL)));

      renderWithProviders(<ImprovementPlanDetailPage planId="plan-1" />, {
        permissions: [
          { code: 'plan_mejora.ver', scope: 'GLOBAL' },
          { code: 'accion_mejora.ver', scope: 'GLOBAL' },
        ],
      });

      expect(await screen.findByRole('link', { name: 'AM-EPIS-01/2027' })).toHaveAttribute(
        'href',
        '/acciones-mejora/action-1',
      );
    });
  });
});
