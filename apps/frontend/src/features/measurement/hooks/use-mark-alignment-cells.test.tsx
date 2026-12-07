import { QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { server } from '@/test/msw/server';
import { createTestQueryClient } from '@/test/render';
import { useAlignmentMatrix } from './use-alignment-matrix';
import { useMarkAlignmentCells } from './use-mark-alignment-cells';

const SAMPLE_VIEW = {
  studyPlan: { id: 'sp-1', curriculumNumber: 4, version: 1, status: 'CURRENT' as const },
  catalogVersion: { id: 'cat-1', number: 1 },
  matrix: { id: 'mat-1', markScale: ['X'] },
  attributes: [{ id: 'attr-1', code: 'AG-C01', name: 'Atributo 1', order: 1 }],
  courses: [{ id: 'cur-1', cycle: 1, code: 'SI-101', name: 'Algoritmos', credits: 4 }],
  marks: [],
};

describe('useMarkAlignmentCells', () => {
  it('invalidates the matrix query on success and on 404/409 conflicts', async () => {
    let getCount = 0;
    let putMode: 'ok' | 'conflict' = 'ok';

    server.use(
      http.get('*/alignment-matrices/sp-1', () => {
        getCount += 1;
        return HttpResponse.json(SAMPLE_VIEW);
      }),
      http.put('*/alignment-matrices/mat-1/marks', () => {
        if (putMode === 'conflict') {
          return HttpResponse.json(
            {
              error: {
                code: 'CONFLICT',
                message: 'El plan es histórico',
                requestId: 'req-1',
              },
            },
            { status: 409 },
          );
        }
        return HttpResponse.json({ view: SAMPLE_VIEW, changed: 1 });
      }),
    );

    const queryClient = createTestQueryClient();
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );

    const { result } = renderHook(
      () => ({
        query: useAlignmentMatrix('sp-1'),
        mutate: useMarkAlignmentCells('sp-1'),
      }),
      { wrapper },
    );

    await waitFor(() => expect(result.current.query.isSuccess).toBe(true));
    expect(getCount).toBe(1);

    await act(async () => {
      await result.current.mutate.mutateAsync({
        matrixId: 'mat-1',
        changes: [{ courseId: 'cur-1', attributeId: 'attr-1', mark: 'X' }],
      });
    });

    await waitFor(() => expect(getCount).toBe(2));

    putMode = 'conflict';
    await act(async () => {
      await expect(
        result.current.mutate.mutateAsync({
          matrixId: 'mat-1',
          changes: [{ courseId: 'cur-1', attributeId: 'attr-1', mark: 'X' }],
        }),
      ).rejects.toThrow();
    });

    await waitFor(() => expect(getCount).toBe(3));
  });
});
