import { StrictMode } from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { server } from '@/test/msw/server';
import { createTestQueryClient } from '@/test/render';
import { SAMPLE_SURVEY_DTO, makeSessionSurveysResponse } from '../test/surveys-fixtures';
import { useCreateSurvey } from './use-create-survey';
import { useSessionSurveys } from './use-session-surveys';

describe('useCreateSurvey (T-034-19)', () => {
  it('sends a single request when the create is triggered twice', async () => {
    let postCalls = 0;
    let releaseGate!: () => void;
    const gate = new Promise<void>((resolve) => {
      releaseGate = resolve;
    });

    server.use(
      http.post('*/sessions/sess-1/surveys', async () => {
        postCalls += 1;
        await gate;
        return HttpResponse.json(SAMPLE_SURVEY_DTO, { status: 201 });
      }),
    );

    const queryClient = createTestQueryClient();
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <StrictMode>
        <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
      </StrictMode>
    );

    const { result } = renderHook(() => useCreateSurvey('sess-1'), { wrapper });

    await act(async () => {
      const firstPromise = result.current.mutateAsync({ title: 'Encuesta empleadores 2026' });
      const secondPromise = result.current.mutateAsync({ title: 'Encuesta empleadores 2026' });
      releaseGate();
      const [first, second] = await Promise.all([firstPromise, secondPromise]);
      expect(first).toEqual(second);
    });

    expect(postCalls).toBe(1);
  });

  it('invalidates the surveys of the session on success and on a 409', async () => {
    let listCalls = 0;
    let shouldConflict = false;

    server.use(
      http.get('*/sessions/sess-1/surveys', () => {
        listCalls += 1;
        return HttpResponse.json(makeSessionSurveysResponse(), { status: 200 });
      }),
      http.post('*/sessions/sess-1/surveys', () => {
        if (shouldConflict) {
          return HttpResponse.json(
            {
              code: 'CONFLICT',
              message: 'Ya existe una encuesta con ese título en la sesión',
            },
            { status: 409 },
          );
        }
        return HttpResponse.json(SAMPLE_SURVEY_DTO, { status: 201 });
      }),
    );

    const queryClient = createTestQueryClient();
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );

    const listHook = renderHook(() => useSessionSurveys('sess-1'), { wrapper });
    await waitFor(() => expect(listHook.result.current.isSuccess).toBe(true));
    expect(listCalls).toBe(1);

    const createHook = renderHook(() => useCreateSurvey('sess-1'), { wrapper });

    await act(async () => {
      await createHook.result.current.mutateAsync({ title: 'Encuesta empleadores 2026' });
    });
    await waitFor(() => expect(listCalls).toBe(2));

    shouldConflict = true;
    await act(async () => {
      await expect(
        createHook.result.current.mutateAsync({ title: 'Encuesta duplicada' }),
      ).rejects.toBeDefined();
    });
    await waitFor(() => expect(listCalls).toBe(3));
  });
});
