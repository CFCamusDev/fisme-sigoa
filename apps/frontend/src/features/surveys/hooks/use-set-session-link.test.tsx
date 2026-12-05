import { StrictMode } from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { server } from '@/test/msw/server';
import { createTestQueryClient } from '@/test/render';
import { makeSessionSurveysResponse } from '../test/surveys-fixtures';
import { useSessionSurveys } from './use-session-surveys';
import { useSetSessionLink } from './use-set-session-link';

const ACTIVE_RESPONSE = {
  surveyId: 'survey-1',
  active: true,
  url: 'https://sigoa.example.com/encuesta/sesion/abc',
};

function createWrapper() {
  const queryClient = createTestQueryClient();
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <StrictMode>
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    </StrictMode>
  );
  return { queryClient, wrapper };
}

describe('useSetSessionLink (HU-037, T-037-05)', () => {
  it('shares one request for concurrent calls', async () => {
    let postCalls = 0;
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    server.use(
      http.post('*/surveys/survey-1/session-link', async () => {
        postCalls += 1;
        await gate;
        return HttpResponse.json(ACTIVE_RESPONSE);
      }),
    );
    const { wrapper } = createWrapper();
    const { result } = renderHook(() => useSetSessionLink('sess-1'), { wrapper });

    await act(async () => {
      const calls = [1, 2, 3, 4, 5].map(() =>
        result.current.mutateAsync({ surveyId: 'survey-1', enabled: true }),
      );
      release();
      const results = await Promise.all(calls);
      for (const item of results) {
        expect(item).toEqual(ACTIVE_RESPONSE);
      }
    });

    expect(postCalls).toBe(1);
    await waitFor(() => expect(result.current.isPending).toBe(false));
  });

  it('keeps the url only in the mutation result and refreshes the survey list', async () => {
    let listCalls = 0;
    server.use(
      http.get('*/sessions/sess-1/surveys', () => {
        listCalls += 1;
        return HttpResponse.json(makeSessionSurveysResponse());
      }),
      http.post('*/surveys/survey-1/session-link', () => HttpResponse.json(ACTIVE_RESPONSE)),
    );
    const { queryClient, wrapper } = createWrapper();
    const { result } = renderHook(
      () => ({ list: useSessionSurveys('sess-1'), link: useSetSessionLink('sess-1') }),
      { wrapper },
    );
    await waitFor(() => expect(result.current.list.isSuccess).toBe(true));
    const callsBefore = listCalls;

    await act(async () => {
      await result.current.link.mutateAsync({ surveyId: 'survey-1', enabled: true });
    });

    await waitFor(() => expect(listCalls).toBeGreaterThan(callsBefore));
    await waitFor(() => expect(result.current.link.isPending).toBe(false));
    expect(result.current.link.data?.url).toBe(ACTIVE_RESPONSE.url);
    const cached = JSON.stringify(
      queryClient
        .getQueryCache()
        .getAll()
        .map((query) => query.state.data),
    );
    expect(cached).not.toContain('/encuesta/sesion/');
  });

  it('refreshes the survey list when the survey is no longer published (409)', async () => {
    let listCalls = 0;
    server.use(
      http.get('*/sessions/sess-1/surveys', () => {
        listCalls += 1;
        return HttpResponse.json(makeSessionSurveysResponse());
      }),
      http.post('*/surveys/survey-1/session-link', () =>
        HttpResponse.json({ code: 'CONFLICT', message: 'No publicada' }, { status: 409 }),
      ),
    );
    const { wrapper } = createWrapper();
    const { result } = renderHook(
      () => ({ list: useSessionSurveys('sess-1'), link: useSetSessionLink('sess-1') }),
      { wrapper },
    );
    await waitFor(() => expect(result.current.list.isSuccess).toBe(true));
    const callsBefore = listCalls;

    await act(async () => {
      await expect(
        result.current.link.mutateAsync({ surveyId: 'survey-1', enabled: true }),
      ).rejects.toMatchObject({ status: 409 });
    });

    await waitFor(() => expect(listCalls).toBeGreaterThan(callsBefore));
    await waitFor(() => expect(result.current.link.isPending).toBe(false));
  });
});
