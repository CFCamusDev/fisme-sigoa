import { QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { server } from '@/test/msw/server';
import { createTestQueryClient } from '@/test/render';
import { useAlignmentMatrix } from './use-alignment-matrix';

const SAMPLE_VIEW = {
  studyPlan: { id: 'sp-1', curriculumNumber: 4, version: 1, status: 'CURRENT' as const },
  catalogVersion: { id: 'cat-1', number: 1 },
  matrix: null,
  attributes: [{ id: 'attr-1', code: 'AG-C01', name: 'Atributo 1', order: 1 }],
  courses: [{ id: 'cur-1', cycle: 1, code: 'SI-101', name: 'Algoritmos', credits: 4 }],
  marks: [],
};

describe('useAlignmentMatrix', () => {
  it('loads the alignment matrix view for a study plan', async () => {
    server.use(http.get('*/alignment-matrices/sp-1', () => HttpResponse.json(SAMPLE_VIEW)));

    const queryClient = createTestQueryClient();
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );

    const { result } = renderHook(() => useAlignmentMatrix('sp-1'), { wrapper });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toEqual(SAMPLE_VIEW);
  });
});
