import { StrictMode } from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { server } from '@/test/msw/server';
import { createTestQueryClient } from '@/test/render';
import {
  SAMPLE_SURVEY_DTO,
  makeSessionSurveysResponse,
  surveyResultsFixture,
} from '../test/surveys-fixtures';
import { useCloseSurvey } from './use-close-survey';
import { useSessionSurveys } from './use-session-surveys';
import { useSurveyResults } from './use-survey-results';

describe('useCloseSurvey (T-035-08)', () => {
  it('sends a single request when close is triggered twice', async () => {
    let postCalls = 0;
    let releaseGate!: () => void;
    const gate = new Promise<void>((resolve) => {
      releaseGate = resolve;
    });

    server.use(
      http.post('*/surveys/survey-1/close', async () => {
        postCalls += 1;
        await gate;
        return HttpResponse.json(
          {
            ...SAMPLE_SURVEY_DTO,
            status: 'CLOSED',
            publishedAt: '2026-12-01T12:00:00.000Z',
            closedAt: '2026-12-01T18:00:00.000Z',
            closeReason: 'Cierre de prueba',
          },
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

    const { result } = renderHook(() => useCloseSurvey('sess-1'), { wrapper });

    await act(async () => {
      const p1 = result.current.mutateAsync({ surveyId: 'survey-1' });
      const p2 = result.current.mutateAsync({ surveyId: 'survey-1' });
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
      http.post('*/surveys/survey-1/close', () => {
        if (shouldConflict) {
          return HttpResponse.json(
            {
              code: 'CONFLICT',
              message: 'Indica un motivo',
              details: [{ path: 'reason', message: 'Indica un motivo' }],
            },
            { status: 409 },
          );
        }
        return HttpResponse.json(
          {
            ...SAMPLE_SURVEY_DTO,
            status: 'CLOSED',
            publishedAt: '2026-12-01T12:00:00.000Z',
            closedAt: '2026-12-01T18:00:00.000Z',
            closeReason: null,
          },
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

    const closeHook = renderHook(() => useCloseSurvey('sess-1'), { wrapper });
    await act(async () => {
      await closeHook.result.current.mutateAsync({ surveyId: 'survey-1' });
    });
    await waitFor(() => expect(listCalls).toBe(2));

    shouldConflict = true;
    await act(async () => {
      await expect(
        closeHook.result.current.mutateAsync({ surveyId: 'survey-1' }),
      ).rejects.toBeDefined();
    });
    await waitFor(() => expect(listCalls).toBe(3));
  });

  it('refreshes the results of the survey after closing it (HU-040)', async () => {
    let resultsCalls = 0;
    server.use(
      http.get('*/surveys/survey-1/results', () => {
        resultsCalls += 1;
        return HttpResponse.json(surveyResultsFixture(), { status: 200 });
      }),
      http.post('*/surveys/survey-1/close', () =>
        HttpResponse.json(
          {
            ...SAMPLE_SURVEY_DTO,
            status: 'CLOSED',
            publishedAt: '2026-12-01T12:00:00.000Z',
            closedAt: '2026-12-01T18:00:00.000Z',
            closeReason: null,
          },
          { status: 200 },
        ),
      ),
    );
    const queryClient = createTestQueryClient();
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );

    const resultsHook = renderHook(() => useSurveyResults('survey-1'), { wrapper });
    await waitFor(() => expect(resultsHook.result.current.isSuccess).toBe(true));
    expect(resultsCalls).toBe(1);

    const closeHook = renderHook(() => useCloseSurvey('sess-1'), { wrapper });
    await act(async () => {
      await closeHook.result.current.mutateAsync({ surveyId: 'survey-1' });
    });

    await waitFor(() => expect(resultsCalls).toBe(2));
  });
});
