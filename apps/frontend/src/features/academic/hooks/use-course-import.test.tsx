import { COURSE_IMPORT_XLSX_MIME } from '@sigoa/shared';
import { QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { HttpResponse, http } from 'msw';
import { describe, expect, it, vi } from 'vitest';
import { server } from '@/test/msw/server';
import { createTestQueryClient } from '@/test/render';
import { courseKeys } from './course-keys';
import { useCourseImport } from './use-course-import';

describe('useCourseImport', () => {
  it('invalidates the list only after confirming', async () => {
    server.use(
      http.post('*/study-plans/sp-1/courses/import', ({ request }) => {
        const url = new URL(request.url);
        const mode = url.searchParams.get('mode') === 'confirm' ? 'confirm' : 'preview';
        return HttpResponse.json(
          {
            mode,
            rows: [],
            validCount: 1,
            invalidCount: 0,
            importedCount: mode === 'confirm' ? 1 : 0,
          },
          { status: mode === 'confirm' ? 201 : 200 },
        );
      }),
    );

    const queryClient = createTestQueryClient();
    const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries');
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );

    const { result } = renderHook(() => useCourseImport(), { wrapper });
    const file = new File([new Uint8Array([0x50, 0x4b, 0x03, 0x04])], 'cursos.xlsx', {
      type: COURSE_IMPORT_XLSX_MIME,
    });

    await act(async () => {
      await result.current.preview.mutateAsync({ studyPlanId: 'sp-1', file });
    });
    expect(invalidateSpy).not.toHaveBeenCalled();

    await act(async () => {
      await result.current.confirm.mutateAsync({ studyPlanId: 'sp-1', file });
    });

    await waitFor(() => expect(result.current.confirm.isSuccess).toBe(true));
    expect(invalidateSpy).toHaveBeenCalledWith({
      queryKey: courseKeys.byPlan('sp-1'),
    });
  });
});
