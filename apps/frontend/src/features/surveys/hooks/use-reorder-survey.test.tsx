import { StrictMode } from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { server } from '@/test/msw/server';
import { createTestQueryClient } from '@/test/render';
import { SAMPLE_SURVEY_DTO, makeSessionSurveysResponse } from '../test/surveys-fixtures';
import { useReorderSurvey } from './use-reorder-survey';
import { useSessionSurveys } from './use-session-surveys';

describe('useReorderSurvey (T-034-19)', () => {
  it('sends a single request when the reorder is triggered twice', async () => {
    let putCalls = 0;
    let releaseGate!: () => void;
    const gate = new Promise<void>((resolve) => {
      releaseGate = resolve;
    });

    server.use(
      http.put('*/surveys/survey-1/order', async () => {
        putCalls += 1;
        await gate;
        return HttpResponse.json(SAMPLE_SURVEY_DTO, { status: 200 });
      }),
    );

    const queryClient = createTestQueryClient();
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <StrictMode>
        <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
      </StrictMode>
    );

    const { result } = renderHook(() => useReorderSurvey('sess-1'), { wrapper });
    const payload = {
      surveyId: 'survey-1',
      data: { sections: [{ id: 'sec-resp', questionIds: ['q-name'] }] },
    };

    await act(async () => {
      const p1 = result.current.mutateAsync(payload);
      const p2 = result.current.mutateAsync(payload);
      releaseGate();
      const [r1, r2] = await Promise.all([p1, p2]);
      expect(r1).toEqual(r2);
    });

    expect(putCalls).toBe(1);
  });

  it('invalidates the surveys of the session on success and on a 409', async () => {
    let listCalls = 0;
    let shouldConflict = false;

    server.use(
      http.get('*/sessions/sess-1/surveys', () => {
        listCalls += 1;
        return HttpResponse.json(makeSessionSurveysResponse(), { status: 200 });
      }),
      http.put('*/surveys/survey-1/order', () => {
        if (shouldConflict) {
          return HttpResponse.json(
            { code: 'CONFLICT', message: 'La encuesta ya no admite cambios' },
            { status: 409 },
          );
        }
        return HttpResponse.json(SAMPLE_SURVEY_DTO, { status: 200 });
      }),
    );

    const queryClient = createTestQueryClient();
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );

    const listHook = renderHook(() => useSessionSurveys('sess-1'), { wrapper });
    await waitFor(() => expect(listHook.result.current.isSuccess).toBe(true));
    expect(listCalls).toBe(1);

    const reorderHook = renderHook(() => useReorderSurvey('sess-1'), { wrapper });
    await act(async () => {
      await reorderHook.result.current.mutateAsync({
        surveyId: 'survey-1',
        data: { sections: [{ id: 'sec-resp', questionIds: ['q-name'] }] },
      });
    });
    await waitFor(() => expect(listCalls).toBe(2));

    shouldConflict = true;
    await act(async () => {
      await expect(
        reorderHook.result.current.mutateAsync({
          surveyId: 'survey-1',
          data: { sections: [{ id: 'sec-resp', questionIds: ['q-name'] }] },
        }),
      ).rejects.toBeDefined();
    });
    await waitFor(() => expect(listCalls).toBe(3));
  });
});
