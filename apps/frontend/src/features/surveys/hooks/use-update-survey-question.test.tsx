import { StrictMode } from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { server } from '@/test/msw/server';
import { createTestQueryClient } from '@/test/render';
import { SAMPLE_AG_QUESTION, makeSessionSurveysResponse } from '../test/surveys-fixtures';
import { useSessionSurveys } from './use-session-surveys';
import { useUpdateSurveyQuestion } from './use-update-survey-question';

describe('useUpdateSurveyQuestion (T-034-19)', () => {
  it('sends a single request when the update is triggered twice', async () => {
    let patchCalls = 0;
    let releaseGate!: () => void;
    const gate = new Promise<void>((resolve) => {
      releaseGate = resolve;
    });

    server.use(
      http.patch('*/survey-questions/q-ag-1', async () => {
        patchCalls += 1;
        await gate;
        return HttpResponse.json({ ...SAMPLE_AG_QUESTION, text: 'Nuevo texto' }, { status: 200 });
      }),
    );

    const queryClient = createTestQueryClient();
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <StrictMode>
        <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
      </StrictMode>
    );

    const { result } = renderHook(() => useUpdateSurveyQuestion('sess-1'), { wrapper });

    await act(async () => {
      const p1 = result.current.mutateAsync({
        questionId: 'q-ag-1',
        data: { text: 'Nuevo texto' },
      });
      const p2 = result.current.mutateAsync({
        questionId: 'q-ag-1',
        data: { text: 'Nuevo texto' },
      });
      releaseGate();
      const [r1, r2] = await Promise.all([p1, p2]);
      expect(r1).toEqual(r2);
    });

    expect(patchCalls).toBe(1);
  });

  it('invalidates the surveys of the session on success and on a 409', async () => {
    let listCalls = 0;
    let shouldConflict = false;

    server.use(
      http.get('*/sessions/sess-1/surveys', () => {
        listCalls += 1;
        return HttpResponse.json(makeSessionSurveysResponse(), { status: 200 });
      }),
      http.patch('*/survey-questions/q-ag-1', () => {
        if (shouldConflict) {
          return HttpResponse.json(
            { code: 'CONFLICT', message: 'La encuesta ya no admite cambios' },
            { status: 409 },
          );
        }
        return HttpResponse.json({ ...SAMPLE_AG_QUESTION, text: 'Nuevo' }, { status: 200 });
      }),
    );

    const queryClient = createTestQueryClient();
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );

    const listHook = renderHook(() => useSessionSurveys('sess-1'), { wrapper });
    await waitFor(() => expect(listHook.result.current.isSuccess).toBe(true));
    expect(listCalls).toBe(1);

    const updateHook = renderHook(() => useUpdateSurveyQuestion('sess-1'), { wrapper });
    await act(async () => {
      await updateHook.result.current.mutateAsync({
        questionId: 'q-ag-1',
        data: { text: 'Nuevo' },
      });
    });
    await waitFor(() => expect(listCalls).toBe(2));

    shouldConflict = true;
    await act(async () => {
      await expect(
        updateHook.result.current.mutateAsync({
          questionId: 'q-ag-1',
          data: { text: 'Otro' },
        }),
      ).rejects.toBeDefined();
    });
    await waitFor(() => expect(listCalls).toBe(3));
  });
});
