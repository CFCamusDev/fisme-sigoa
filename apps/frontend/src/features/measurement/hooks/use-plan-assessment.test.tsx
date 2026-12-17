import { QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { server } from '@/test/msw/server';
import { createTestQueryClient } from '@/test/render';
import { usePlanAssessment } from './use-plan-assessment';
import { useSavePlanAssessmentItems } from './use-save-plan-assessment-items';

const SAMPLE_VIEW = {
  execution: { id: 'exec-1', name: 'Medición directa 2026-II', status: 'IN_PROGRESS' },
  semester: { id: 'sem-1', code: '2026-II' },
  catalogVersion: { id: 'cat-1', number: 1 },
  plan: { id: 'pa-1', status: 'DRAFT' as const, approvedAt: null, approvedBy: null },
  defaults: { directWeight: 70, indirectWeight: 30, target: 70 },
  attributes: [{ id: 'ag-1', code: 'AG-C01', name: 'Atributo 1', order: 1, weightSum: 0 }],
  items: [],
  alignedCourses: [],
};

describe('useSavePlanAssessmentItems', () => {
  it('invalidates the plan query on success and on 404/409 without retrying', async () => {
    let getCount = 0;
    let putCount = 0;
    let putMode: 'ok' | 'conflict' = 'ok';

    server.use(
      http.get('*/plan-assessments', () => {
        getCount += 1;
        return HttpResponse.json({ view: SAMPLE_VIEW });
      }),
      http.put('*/plan-assessments/pa-1/items', () => {
        putCount += 1;
        if (putMode === 'conflict') {
          return HttpResponse.json(
            {
              error: {
                code: 'CONFLICT',
                message: 'El plan ya fue aprobado',
                requestId: 'req-1',
              },
            },
            { status: 409 },
          );
        }
        return HttpResponse.json({ view: SAMPLE_VIEW, changed: true });
      }),
    );

    const queryClient = createTestQueryClient();
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );

    const { result } = renderHook(
      () => ({
        query: usePlanAssessment('exec-1'),
        save: useSavePlanAssessmentItems('exec-1'),
      }),
      { wrapper },
    );

    await waitFor(() => expect(result.current.query.isSuccess).toBe(true));
    expect(getCount).toBe(1);

    await act(async () => {
      await result.current.save.mutateAsync({
        planId: 'pa-1',
        body: { attributeId: 'ag-1', items: [] },
      });
    });
    await waitFor(() => expect(getCount).toBe(2));

    putMode = 'conflict';
    await act(async () => {
      await expect(
        result.current.save.mutateAsync({
          planId: 'pa-1',
          body: { attributeId: 'ag-1', items: [] },
        }),
      ).rejects.toThrow();
    });
    await waitFor(() => expect(getCount).toBe(3));
    expect(putCount).toBe(2);
  });

  it('resolves after the revalidation finishes', async () => {
    let getCalls = 0;
    let releaseRefetch!: () => void;
    const refetchGate = new Promise<void>((resolve) => {
      releaseRefetch = resolve;
    });

    server.use(
      http.get('*/plan-assessments', async () => {
        getCalls += 1;
        if (getCalls === 2) {
          await refetchGate;
        }
        return HttpResponse.json({ view: SAMPLE_VIEW });
      }),
      http.put('*/plan-assessments/pa-1/items', () =>
        HttpResponse.json({ view: SAMPLE_VIEW, changed: true }),
      ),
    );

    const queryClient = createTestQueryClient();
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );

    const { result } = renderHook(
      () => ({
        query: usePlanAssessment('exec-1'),
        save: useSavePlanAssessmentItems('exec-1'),
      }),
      { wrapper },
    );

    await waitFor(() => expect(result.current.query.isSuccess).toBe(true));

    let settled = false;
    let pendingMutation!: Promise<unknown>;
    act(() => {
      pendingMutation = result.current.save
        .mutateAsync({
          planId: 'pa-1',
          body: { attributeId: 'ag-1', items: [] },
        })
        .then((res) => {
          settled = true;
          return res;
        });
    });

    await waitFor(() => expect(getCalls).toBe(2));
    expect(settled).toBe(false);

    releaseRefetch();
    await act(async () => {
      await pendingMutation;
    });
    expect(settled).toBe(true);
  });
});
