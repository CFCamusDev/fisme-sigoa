import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { server } from '@/test/msw/server';
import {
  approvePlanAssessment,
  getPlanAssessment,
  openPlanAssessment,
  savePlanAssessmentItems,
} from './index';

const BASE_VIEW = {
  execution: { id: 'exec-1', name: 'Medición directa 2026-II', status: 'IN_PROGRESS' },
  semester: { id: 'sem-1', code: '2026-II' },
  catalogVersion: { id: 'cat-1', number: 1 },
  plan: null,
  defaults: { directWeight: 70, indirectWeight: 30, target: 70 },
  attributes: [
    { id: 'ag-1', code: 'AG-C01', name: 'Resolución de problemas', order: 1, weightSum: 0 },
  ],
  items: [],
  alignedCourses: [
    { attributeId: 'ag-1', courseId: 'c-1', cycle: 5, code: 'SI-501', name: 'Ingeniería' },
  ],
};

describe('plan-assessment API client', () => {
  it('parses the view with a null plan', async () => {
    server.use(http.get('*/plan-assessments', () => HttpResponse.json({ view: BASE_VIEW })));

    const view = await getPlanAssessment('exec-1');
    expect(view).toEqual(BASE_VIEW);
  });

  it('sends the rows of one attribute and opens or approves the plan', async () => {
    const draftView = {
      ...BASE_VIEW,
      plan: { id: 'pa-1', status: 'DRAFT' as const, approvedAt: null, approvedBy: null },
    };

    server.use(
      http.post('*/plan-assessments', () =>
        HttpResponse.json({ view: draftView, created: true }, { status: 201 }),
      ),
      http.put('*/plan-assessments/pa-1/items', async ({ request }) => {
        const body = (await request.json()) as { attributeId: string };
        expect(body.attributeId).toBe('ag-1');
        return HttpResponse.json({ view: draftView, changed: true });
      }),
      http.post('*/plan-assessments/pa-1/approve', () =>
        HttpResponse.json({
          view: {
            ...draftView,
            plan: {
              id: 'pa-1',
              status: 'APPROVED' as const,
              approvedAt: '2026-08-15T10:00:00.000Z',
              approvedBy: 'president-1',
            },
          },
        }),
      ),
    );

    expect(await openPlanAssessment({ executionId: 'exec-1' })).toEqual({
      view: draftView,
      created: true,
    });
    expect(
      await savePlanAssessmentItems({
        planId: 'pa-1',
        body: { attributeId: 'ag-1', items: [] },
      }),
    ).toEqual({ view: draftView, changed: true });

    const approved = await approvePlanAssessment('pa-1');
    expect(approved.view.plan?.status).toBe('APPROVED');
  });

  it('fails when the response does not match the schema', async () => {
    server.use(http.get('*/plan-assessments', () => HttpResponse.json({ unexpected: true })));

    await expect(getPlanAssessment('exec-1')).rejects.toThrow();
  });
});
