import { QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { server } from '@/test/msw/server';
import { createTestQueryClient } from '@/test/render';
import { surveyResultsFixture } from '../test/surveys-fixtures';
import { useSurveyResults } from './use-survey-results';

describe('useSurveyResults (HU-040, T-040-06)', () => {
  function setup() {
    const queryClient = createTestQueryClient();
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
    return { queryClient, wrapper };
  }

  it('loads the results of a survey', async () => {
    server.use(
      http.get('*/surveys/survey-1/results', () =>
        HttpResponse.json(surveyResultsFixture(), { status: 200 }),
      ),
    );
    const { queryClient, wrapper } = setup();

    const { result, unmount } = renderHook(() => useSurveyResults('survey-1'), { wrapper });

    await waitFor(() => expect(result.current.data?.totalRespondents).toBe(8));
    unmount();
    queryClient.clear();
  });

  it('does not request anything when disabled', async () => {
    let calls = 0;
    server.use(
      http.get('*/surveys/survey-1/results', () => {
        calls += 1;
        return HttpResponse.json(surveyResultsFixture(), { status: 200 });
      }),
    );
    const { queryClient, wrapper } = setup();

    const { result, unmount } = renderHook(() => useSurveyResults('survey-1', { enabled: false }), {
      wrapper,
    });

    expect(result.current.fetchStatus).toBe('idle');
    expect(calls).toBe(0);
    unmount();
    queryClient.clear();
  });
});
