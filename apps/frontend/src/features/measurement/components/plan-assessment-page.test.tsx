import type { PlanAssessmentViewDto } from '@sigoa/shared';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { server } from '@/test/msw/server';
import { renderWithProviders } from '@/test/render';
import { PlanAssessmentPage } from './plan-assessment-page';

const VIEW_PERMISSIONS = [{ code: 'plan_assessment.ver', scope: 'GLOBAL' as const }];
const EDIT_PERMISSIONS = [
  { code: 'plan_assessment.ver', scope: 'GLOBAL' as const },
  { code: 'plan_assessment.editar', scope: 'GLOBAL' as const },
];
const PRESIDENT_PERMISSIONS = [
  ...EDIT_PERMISSIONS,
  { code: 'plan_assessment.aprobar', scope: 'GLOBAL' as const },
];

function createGate() {
  let release!: () => void;
  const promise = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { promise, release };
}

function createView(overrides: Partial<PlanAssessmentViewDto> = {}): PlanAssessmentViewDto {
  return {
    execution: { id: 'exec-1', name: 'Medición directa 2026-II', status: 'IN_PROGRESS' },
    semester: { id: 'sem-1', code: '2026-II' },
    catalogVersion: { id: 'cat-1', number: 1 },
    plan: {
      id: 'pa-1',
      status: 'DRAFT',
      approvedAt: null,
      approvedBy: null,
    },
    defaults: { directWeight: 70, indirectWeight: 30, target: 70 },
    attributes: [
      { id: 'ag-1', code: 'AG-C01', name: 'Resolución de problemas', order: 1, weightSum: 0 },
      { id: 'ag-2', code: 'AG-C02', name: 'Diseño de ingeniería', order: 2, weightSum: 0 },
    ],
    items: [],
    alignedCourses: [
      { attributeId: 'ag-1', courseId: 'c-1', cycle: 5, code: 'SI-501', name: 'Ingeniería' },
      { attributeId: 'ag-2', courseId: 'c-2', cycle: 6, code: 'SI-601', name: 'Arquitectura' },
    ],
    ...overrides,
  };
}

describe('PlanAssessmentPage', () => {
  it('shows the loading, error and empty states', async () => {
    const gate = createGate();
    let mode: 'pending' | 'error' | 'empty' = 'pending';

    server.use(
      http.get('*/plan-assessments', async () => {
        if (mode === 'pending') {
          await gate.promise;
          return HttpResponse.json(
            {
              error: { code: 'INTERNAL_ERROR', message: 'Error de prueba', requestId: 'req-1' },
            },
            { status: 500 },
          );
        }
        if (mode === 'error') {
          return HttpResponse.json(
            { error: { code: 'CONFLICT', message: 'Semestre sin configurar', requestId: 'req-2' } },
            { status: 409 },
          );
        }
        return HttpResponse.json({ view: createView({ plan: null }) });
      }),
    );

    renderWithProviders(<PlanAssessmentPage executionId="exec-1" />, {
      permissions: EDIT_PERMISSIONS,
    });

    expect(await screen.findByRole('status')).toHaveTextContent('Cargando Plan Assessment…');

    mode = 'error';
    gate.release();
    expect(await screen.findByText('No se pudo cargar el Plan Assessment')).toBeInTheDocument();

    mode = 'empty';
    await userEvent.setup().click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByText('Aún no se abrió el Plan Assessment')).toBeInTheDocument();
  });

  it('offers to open the plan only with plan_assessment.editar', async () => {
    server.use(
      http.get('*/plan-assessments', () => HttpResponse.json({ view: createView({ plan: null }) })),
    );

    const { unmount } = renderWithProviders(<PlanAssessmentPage executionId="exec-1" />, {
      permissions: VIEW_PERMISSIONS,
    });

    expect(await screen.findByText('Aún no se abrió el Plan Assessment')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Abrir plan' })).not.toBeInTheDocument();
    unmount();

    renderWithProviders(<PlanAssessmentPage executionId="exec-1" />, {
      permissions: EDIT_PERMISSIONS,
    });
    expect(await screen.findByRole('button', { name: 'Abrir plan' })).toBeInTheDocument();
  });

  it('renders one block per attribute with its weight sum', async () => {
    const view = createView({
      attributes: [
        { id: 'ag-1', code: 'AG-C01', name: 'Resolución de problemas', order: 1, weightSum: 100 },
        { id: 'ag-2', code: 'AG-C02', name: 'Diseño de ingeniería', order: 2, weightSum: 40 },
      ],
    });
    server.use(http.get('*/plan-assessments', () => HttpResponse.json({ view })));

    renderWithProviders(<PlanAssessmentPage executionId="exec-1" />, {
      permissions: EDIT_PERMISSIONS,
    });

    expect(await screen.findByText('AG-C01 — Resolución de problemas')).toBeInTheDocument();
    expect(screen.getByText('AG-C02 — Diseño de ingeniería')).toBeInTheDocument();
    expect(screen.getByText('Pesos: 100 % de 100 %')).toBeInTheDocument();
    expect(screen.getByText('Pesos: 40 % de 100 %')).toBeInTheDocument();
  });

  it('shows the default target of 70 percent and the default weights and offers only aligned courses', async () => {
    const user = userEvent.setup();
    server.use(http.get('*/plan-assessments', () => HttpResponse.json({ view: createView() })));

    renderWithProviders(<PlanAssessmentPage executionId="exec-1" />, {
      permissions: EDIT_PERMISSIONS,
    });

    const includeDirect = await screen.findByLabelText('Incluir medición directa');
    await user.click(includeDirect);

    expect(screen.getByLabelText('Peso (%)')).toHaveValue(70);
    expect(screen.getByLabelText('Meta (%)')).toHaveValue(70);
    expect(screen.getByLabelText('SI-501 — Ingeniería')).toBeInTheDocument();
    expect(screen.queryByLabelText('SI-601 — Arquitectura')).not.toBeInTheDocument();

    const includeIndirect = screen.getByLabelText('Incluir medición indirecta');
    await user.click(includeIndirect);
    const weightInputs = screen.getAllByLabelText('Peso (%)');
    expect(weightInputs[1]).toHaveValue(30);
  });

  it('saves the rows of one attribute and shows a field error from the shared schema', async () => {
    const user = userEvent.setup();
    let currentView = createView();

    server.use(
      http.get('*/plan-assessments', () => HttpResponse.json({ view: currentView })),
      http.put('*/plan-assessments/pa-1/items', async ({ request }) => {
        const body = (await request.json()) as { attributeId: string };
        expect(body.attributeId).toBe('ag-1');
        currentView = createView({
          attributes: [
            {
              id: 'ag-1',
              code: 'AG-C01',
              name: 'Resolución de problemas',
              order: 1,
              weightSum: 70,
            },
            { id: 'ag-2', code: 'AG-C02', name: 'Diseño de ingeniería', order: 2, weightSum: 0 },
          ],
        });
        return HttpResponse.json({ view: currentView, changed: true });
      }),
    );

    renderWithProviders(<PlanAssessmentPage executionId="exec-1" />, {
      permissions: EDIT_PERMISSIONS,
    });

    await user.click(await screen.findByLabelText('Incluir medición directa'));
    await user.click(screen.getByRole('button', { name: 'Guardar atributo' }));

    expect(await screen.findByText('El campo enfoque es obligatorio')).toBeInTheDocument();

    await user.type(screen.getByLabelText('Enfoque'), 'Evaluación sumativa');
    await user.type(screen.getByLabelText('Método'), 'Rúbrica');
    await user.type(screen.getByLabelText('Evidencia'), 'Informe final');
    await user.type(screen.getByLabelText('Responsable'), 'Coordinador de área');
    await user.type(screen.getByLabelText('Frecuencia'), 'Semestral');
    await user.click(screen.getByLabelText('SI-501 — Ingeniería'));
    await user.click(screen.getByRole('button', { name: 'Guardar atributo' }));

    await waitFor(() => expect(screen.getByText('Pesos: 70 % de 100 %')).toBeInTheDocument());
  });

  it('renders the approved plan as read-only and hides approve button without permission', async () => {
    const approvedView = createView({
      plan: {
        id: 'pa-1',
        status: 'APPROVED',
        approvedAt: '2026-08-15T10:00:00.000Z',
        approvedBy: 'president-1',
      },
    });
    server.use(http.get('*/plan-assessments', () => HttpResponse.json({ view: approvedView })));

    const { unmount } = renderWithProviders(<PlanAssessmentPage executionId="exec-1" />, {
      permissions: PRESIDENT_PERMISSIONS,
    });

    expect(
      await screen.findByText(
        'El Plan Assessment está aprobado y bloqueado para edición en este semestre.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Guardar atributo' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Aprobar plan' })).not.toBeInTheDocument();
    unmount();

    server.use(http.get('*/plan-assessments', () => HttpResponse.json({ view: createView() })));
    renderWithProviders(<PlanAssessmentPage executionId="exec-1" />, {
      permissions: EDIT_PERMISSIONS,
    });
    expect(await screen.findByText('AG-C01 — Resolución de problemas')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Aprobar plan' })).not.toBeInTheDocument();
  });

  it('lists the attributes to fix when approval is refused and treats already approved as approved state', async () => {
    const user = userEvent.setup();
    let mode: 'not-ready' | 'already-approved' = 'not-ready';
    let currentView = createView();

    server.use(
      http.get('*/plan-assessments', () => HttpResponse.json({ view: currentView })),
      http.post('*/plan-assessments/pa-1/approve', () => {
        if (mode === 'not-ready') {
          return HttpResponse.json(
            {
              error: {
                code: 'CONFLICT',
                message: 'El Plan Assessment no cumple los requisitos para aprobarse.',
                details: [
                  {
                    path: 'attributes.AG-C01',
                    message: 'AG-C01: los pesos suman 0 % (deben sumar 100 %).',
                  },
                ],
                requestId: 'req-1',
              },
            },
            { status: 409 },
          );
        }
        currentView = createView({
          plan: {
            id: 'pa-1',
            status: 'APPROVED',
            approvedAt: '2026-08-15T10:00:00.000Z',
            approvedBy: 'president-2',
          },
        });
        return HttpResponse.json(
          {
            error: {
              code: 'CONFLICT',
              message: 'El Plan Assessment ya no está en borrador (estado actual: APPROVED).',
              requestId: 'req-2',
            },
          },
          { status: 409 },
        );
      }),
    );

    renderWithProviders(<PlanAssessmentPage executionId="exec-1" />, {
      permissions: PRESIDENT_PERMISSIONS,
    });

    await user.click(await screen.findByRole('button', { name: 'Aprobar plan' }));
    await user.click(screen.getByRole('button', { name: 'Confirmar aprobación' }));

    expect(
      await screen.findByText('AG-C01: los pesos suman 0 % (deben sumar 100 %).'),
    ).toBeInTheDocument();

    mode = 'already-approved';
    await user.click(screen.getByRole('button', { name: 'Confirmar aprobación' }));

    expect(
      await screen.findByText(
        'El Plan Assessment está aprobado y bloqueado para edición en este semestre.',
      ),
    ).toBeInTheDocument();
  });

  it('disables the approve button and sends a single request while approving, and disables the attribute form while saving', async () => {
    const user = userEvent.setup();
    const saveGate = createGate();
    const approveGate = createGate();
    let saveCalls = 0;
    let approveCalls = 0;
    let currentView = createView();

    server.use(
      http.get('*/plan-assessments', () => HttpResponse.json({ view: currentView })),
      http.put('*/plan-assessments/pa-1/items', async () => {
        saveCalls += 1;
        await saveGate.promise;
        return HttpResponse.json({ view: currentView, changed: true });
      }),
      http.post('*/plan-assessments/pa-1/approve', async () => {
        approveCalls += 1;
        await approveGate.promise;
        currentView = createView({
          plan: {
            id: 'pa-1',
            status: 'APPROVED',
            approvedAt: '2026-08-15T10:00:00.000Z',
            approvedBy: 'president-1',
          },
        });
        return HttpResponse.json({ view: currentView });
      }),
    );

    renderWithProviders(<PlanAssessmentPage executionId="exec-1" />, {
      permissions: PRESIDENT_PERMISSIONS,
    });

    await user.click(await screen.findByLabelText('Incluir medición directa'));
    await user.type(screen.getByLabelText('Enfoque'), 'Evaluación sumativa');
    await user.type(screen.getByLabelText('Método'), 'Rúbrica');
    await user.type(screen.getByLabelText('Evidencia'), 'Informe final');
    await user.type(screen.getByLabelText('Responsable'), 'Coordinador');
    await user.type(screen.getByLabelText('Frecuencia'), 'Semestral');
    await user.click(screen.getByLabelText('SI-501 — Ingeniería'));

    await user.click(screen.getByRole('button', { name: 'Guardar atributo' }));
    const savingBtn = await screen.findByRole('button', { name: 'Guardando…' });
    expect(savingBtn).toBeDisabled();
    saveGate.release();
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Guardar atributo' })).toBeInTheDocument(),
    );
    expect(saveCalls).toBe(1);

    await user.click(screen.getByRole('button', { name: 'Aprobar plan' }));
    await user.click(screen.getByRole('button', { name: 'Confirmar aprobación' }));
    const approvingBtn = await screen.findByRole('button', { name: 'Aprobando…' });
    expect(approvingBtn).toBeDisabled();
    approveGate.release();
    await waitFor(() =>
      expect(
        screen.getByText(
          'El Plan Assessment está aprobado y bloqueado para edición en este semestre.',
        ),
      ).toBeInTheDocument(),
    );
    expect(approveCalls).toBe(1);
  });

  it('is operable by keyboard', async () => {
    const user = userEvent.setup();
    server.use(http.get('*/plan-assessments', () => HttpResponse.json({ view: createView() })));

    renderWithProviders(<PlanAssessmentPage executionId="exec-1" />, {
      permissions: PRESIDENT_PERMISSIONS,
    });

    const approveButton = await screen.findByRole('button', { name: 'Aprobar plan' });
    approveButton.focus();
    await user.keyboard('{Enter}');

    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('shows Atributo guardado after saving and updates the weight summary', async () => {
    const user = userEvent.setup();
    let currentView = createView();

    server.use(
      http.get('*/plan-assessments', () => HttpResponse.json({ view: currentView })),
      http.put('*/plan-assessments/pa-1/items', () => {
        currentView = createView({
          attributes: [
            { id: 'ag-1', code: 'AG-C01', name: 'Trabajo en equipo', order: 1, weightSum: 70 },
          ],
          items: [
            {
              id: 'item-1',
              attributeId: 'ag-1',
              measurementType: 'DIRECT',
              focus: 'Evaluación sumativa',
              weight: 70,
              method: 'Rúbrica',
              courses: [{ id: 'co-1', code: 'SI-501', name: 'Ingeniería', group: 'A' }],
              evidence: 'Informe final',
              responsible: 'Coordinador',
              frequency: 'Semestral',
              target: 70,
            },
          ],
        });
        return HttpResponse.json({ view: currentView, changed: true });
      }),
    );

    renderWithProviders(<PlanAssessmentPage executionId="exec-1" />, {
      permissions: PRESIDENT_PERMISSIONS,
    });

    await user.click(await screen.findByLabelText('Incluir medición directa'));
    await user.type(screen.getByLabelText('Enfoque'), 'Evaluación sumativa');
    await user.type(screen.getByLabelText('Método'), 'Rúbrica');
    await user.type(screen.getByLabelText('Evidencia'), 'Informe final');
    await user.type(screen.getByLabelText('Responsable'), 'Coordinador');
    await user.type(screen.getByLabelText('Frecuencia'), 'Semestral');
    await user.click(screen.getByLabelText('SI-501 — Ingeniería'));

    await user.click(screen.getByRole('button', { name: 'Guardar atributo' }));

    expect(await screen.findByText('Atributo guardado')).toBeInTheDocument();
    expect(screen.getByText('Pesos: 70 % de 100 %')).toBeInTheDocument();
  });

  it('hides the saved message when the form is edited again', async () => {
    const user = userEvent.setup();
    let currentView = createView();

    server.use(
      http.get('*/plan-assessments', () => HttpResponse.json({ view: currentView })),
      http.put('*/plan-assessments/pa-1/items', () => {
        currentView = createView({
          attributes: [
            { id: 'ag-1', code: 'AG-C01', name: 'Trabajo en equipo', order: 1, weightSum: 70 },
          ],
          items: [
            {
              id: 'item-1',
              attributeId: 'ag-1',
              measurementType: 'DIRECT',
              focus: 'Evaluación sumativa',
              weight: 70,
              method: 'Rúbrica',
              courses: [{ id: 'co-1', code: 'SI-501', name: 'Ingeniería', group: 'A' }],
              evidence: 'Informe final',
              responsible: 'Coordinador',
              frequency: 'Semestral',
              target: 70,
            },
          ],
        });
        return HttpResponse.json({ view: currentView, changed: true });
      }),
    );

    renderWithProviders(<PlanAssessmentPage executionId="exec-1" />, {
      permissions: PRESIDENT_PERMISSIONS,
    });

    await user.click(await screen.findByLabelText('Incluir medición directa'));
    await user.type(screen.getByLabelText('Enfoque'), 'Evaluación sumativa');
    await user.type(screen.getByLabelText('Método'), 'Rúbrica');
    await user.type(screen.getByLabelText('Evidencia'), 'Informe final');
    await user.type(screen.getByLabelText('Responsable'), 'Coordinador');
    await user.type(screen.getByLabelText('Frecuencia'), 'Semestral');
    await user.click(screen.getByLabelText('SI-501 — Ingeniería'));

    await user.click(screen.getByRole('button', { name: 'Guardar atributo' }));
    expect(await screen.findByText('Atributo guardado')).toBeInTheDocument();

    await user.type(screen.getByLabelText('Enfoque'), ' revisado');
    expect(screen.queryByText('Atributo guardado')).not.toBeInTheDocument();
  });

  it('does not show it when the save fails', async () => {
    const user = userEvent.setup();

    server.use(
      http.get('*/plan-assessments', () => HttpResponse.json({ view: createView() })),
      http.put('*/plan-assessments/pa-1/items', () =>
        HttpResponse.json(
          {
            error: { code: 'VALIDATION_ERROR', message: 'Error de validación', requestId: 'req-e' },
          },
          { status: 400 },
        ),
      ),
    );

    renderWithProviders(<PlanAssessmentPage executionId="exec-1" />, {
      permissions: PRESIDENT_PERMISSIONS,
    });

    await user.click(await screen.findByLabelText('Incluir medición directa'));
    await user.type(screen.getByLabelText('Enfoque'), 'Evaluación sumativa');
    await user.type(screen.getByLabelText('Método'), 'Rúbrica');
    await user.type(screen.getByLabelText('Evidencia'), 'Informe final');
    await user.type(screen.getByLabelText('Responsable'), 'Coordinador');
    await user.type(screen.getByLabelText('Frecuencia'), 'Semestral');
    await user.click(screen.getByLabelText('SI-501 — Ingeniería'));

    await user.click(screen.getByRole('button', { name: 'Guardar atributo' }));

    expect(await screen.findByText('Error de validación')).toBeInTheDocument();
    expect(screen.queryByText('Atributo guardado')).not.toBeInTheDocument();
  });

  it('sends one save on a double click', async () => {
    const user = userEvent.setup();
    const saveGate = createGate();
    let saveCalls = 0;

    server.use(
      http.get('*/plan-assessments', () => HttpResponse.json({ view: createView() })),
      http.put('*/plan-assessments/pa-1/items', async () => {
        saveCalls += 1;
        await saveGate.promise;
        return HttpResponse.json({ view: createView(), changed: true });
      }),
    );

    renderWithProviders(<PlanAssessmentPage executionId="exec-1" />, {
      permissions: PRESIDENT_PERMISSIONS,
    });

    await user.click(await screen.findByLabelText('Incluir medición directa'));
    await user.type(screen.getByLabelText('Enfoque'), 'Evaluación sumativa');
    await user.type(screen.getByLabelText('Método'), 'Rúbrica');
    await user.type(screen.getByLabelText('Evidencia'), 'Informe final');
    await user.type(screen.getByLabelText('Responsable'), 'Coordinador');
    await user.type(screen.getByLabelText('Frecuencia'), 'Semestral');
    await user.click(screen.getByLabelText('SI-501 — Ingeniería'));

    const saveBtn = screen.getByRole('button', { name: 'Guardar atributo' });
    await user.dblClick(saveBtn);

    const savingBtn = await screen.findByRole('button', { name: 'Guardando…' });
    expect(savingBtn).toBeDisabled();
    expect(saveCalls).toBe(1);

    saveGate.release();
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Guardar atributo' })).toBeInTheDocument(),
    );
    expect(saveCalls).toBe(1);
  });
});
