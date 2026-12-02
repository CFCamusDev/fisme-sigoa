import { QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { server } from '@/test/msw/server';
import { createTestQueryClient } from '@/test/render';
import { participationRefetchInterval, useSurveyParticipation } from './use-survey-participation';

const base = {
  surveyId: 'survey-1',
  surveyStatus: 'PUBLISHED' as const,
  invited: 10,
  answered: 1,
  pending: 9,
  expired: 0,
  minRequired: 3,
  remainingToMinimum: 2,
  minimumReached: false,
  generatedAt: '2026-12-02T15:00:00.000Z',
};

describe('useSurveyParticipation (HU-039, T-039-05, CA2)', () => {
  it('refetches on the interval and reflects a new response', async () => {
    let calls = 0;
    server.use(
      http.get('*/surveys/survey-1/participation', () => {
        calls += 1;
        return HttpResponse.json({ ...base, answered: calls }, { status: 200 });
      }),
    );

    const queryClient = createTestQueryClient();
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );

    const { result, unmount } = renderHook(
      () => useSurveyParticipation('survey-1', { refetchIntervalMs: 20 }),
      { wrapper },
    );

    await waitFor(() => expect(result.current.data?.answered).toBeGreaterThanOrEqual(1));
    const firstCount = result.current.data?.answered ?? 0;
    await waitFor(() => expect(result.current.data?.answered).toBeGreaterThan(firstCount));

    unmount();
    queryClient.clear();
  });

  it('does not request anything when disabled', async () => {
    let calls = 0;
    server.use(
      http.get('*/surveys/survey-1/participation', () => {
        calls += 1;
        return HttpResponse.json(base, { status: 200 });
      }),
    );
    const queryClient = createTestQueryClient();
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );

    const { result, unmount } = renderHook(
      () => useSurveyParticipation('survey-1', { enabled: false }),
      { wrapper },
    );

    expect(result.current.fetchStatus).toBe('idle');
    expect(calls).toBe(0);

    unmount();
    queryClient.clear();
  });

  it('polls only while the survey is published', () => {
    expect(participationRefetchInterval(undefined, 15_000)).toBe(false);
    expect(participationRefetchInterval(base, 15_000)).toBe(15_000);
    expect(participationRefetchInterval({ ...base, surveyStatus: 'CLOSED' }, 15_000)).toBe(false);
  });
});
