import { StrictMode } from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { server } from '@/test/msw/server';
import { createTestQueryClient } from '@/test/render';
import { SAMPLE_SURVEY_DTO, makeSessionSurveysResponse } from '../test/surveys-fixtures';
import { usePublishSurvey } from './use-publish-survey';
import { useSessionSurveys } from './use-session-surveys';

describe('usePublishSurvey (T-035-08)', () => {
  it('sends a single request when publish is triggered twice', async () => {
    let postCalls = 0;
    let releaseGate!: () => void;
    const gate = new Promise<void>((resolve) => {
      releaseGate = resolve;
    });

    server.use(
      http.post('*/surveys/survey-1/publish', async () => {
        postCalls += 1;
        await gate;
        return HttpResponse.json(
          { ...SAMPLE_SURVEY_DTO, status: 'PUBLISHED', publishedAt: '2026-12-01T12:00:00.000Z' },
          { status: 200 },
        );
      }),
    );

    const queryClient = createTestQueryClient();
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <StrictMode>
        <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
      </StrictMode>
    );

    const { result } = renderHook(() => usePublishSurvey('sess-1'), { wrapper });

    await act(async () => {
      const p1 = result.current.mutateAsync('survey-1');
      const p2 = result.current.mutateAsync('survey-1');
      releaseGate();
      const [r1, r2] = await Promise.all([p1, p2]);
      expect(r1).toEqual(r2);
    });

    expect(postCalls).toBe(1);
  });

  it('invalidates the surveys of the session on success and on 409', async () => {
    let listCalls = 0;
    let shouldConflict = false;

    server.use(
      http.get('*/sessions/sess-1/surveys', () => {
        listCalls += 1;
        return HttpResponse.json(makeSessionSurveysResponse(), { status: 200 });
      }),
      http.post('*/surveys/survey-1/publish', () => {
        if (shouldConflict) {
          return HttpResponse.json(
            { code: 'CONFLICT', message: 'La encuesta ya fue publicada' },
            { status: 409 },
          );
        }
        return HttpResponse.json(
          { ...SAMPLE_SURVEY_DTO, status: 'PUBLISHED', publishedAt: '2026-12-01T12:00:00.000Z' },
          { status: 200 },
        );
      }),
    );

    const queryClient = createTestQueryClient();
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );

    const listHook = renderHook(() => useSessionSurveys('sess-1'), { wrapper });
    await waitFor(() => expect(listHook.result.current.isSuccess).toBe(true));
    expect(listCalls).toBe(1);

    const publishHook = renderHook(() => usePublishSurvey('sess-1'), { wrapper });
    await act(async () => {
      await publishHook.result.current.mutateAsync('survey-1');
    });
    await waitFor(() => expect(listCalls).toBe(2));

    shouldConflict = true;
    await act(async () => {
      await expect(publishHook.result.current.mutateAsync('survey-1')).rejects.toBeDefined();
    });
    await waitFor(() => expect(listCalls).toBe(3));
  });
});
