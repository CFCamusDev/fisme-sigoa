import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import { HttpResponse, http } from 'msw';
import type { ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
import { server } from '@/test/msw/server';
import { useDashboard } from './use-dashboard';

const dashboard = {
  scope: 'GLOBAL',
  generatedAt: '2026-12-10T15:00:00.000Z',
  semester: { code: '2026-II' },
  upcomingDays: 14,
  executionsByStatus: [{ status: 'IN_PROGRESS', count: 2 }],
  activities: { overdue: 0, upcoming: 0, items: [] },
  surveyParticipation: [],
  attributeAchievement: [],
  improvementActionsByStatus: [{ status: 'IDENTIFIED', count: 1 }],
  myCourses: null,
};

function wrapper() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return function Wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  };
}

describe('useDashboard (HU-069, T-069-08)', () => {
  it('loads the dashboard and sends only the given filters', async () => {
    let received = '';
    server.use(
      http.get('*/dashboard', ({ request }) => {
        received = new URL(request.url).search;
        return HttpResponse.json(dashboard);
      }),
    );

    const { result } = renderHook(() => useDashboard({ semester: '2026-II', upcomingDays: 30 }), {
      wrapper: wrapper(),
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data?.semester).toEqual({ code: '2026-II' });
    expect(received).toBe('?semester=2026-II&upcomingDays=30');
  });

  it('sends no query string without filters', async () => {
    let received = 'unset';
    server.use(
      http.get('*/dashboard', ({ request }) => {
        received = new URL(request.url).search;
        return HttpResponse.json(dashboard);
      }),
    );

    const { result } = renderHook(() => useDashboard(), { wrapper: wrapper() });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(received).toBe('');
  });

  it('reports an invalid response as an error instead of rendering it', async () => {
    server.use(http.get('*/dashboard', () => HttpResponse.json({ scope: 'GLOBAL' })));

    const { result } = renderHook(() => useDashboard(), { wrapper: wrapper() });

    await waitFor(() => expect(result.current.isError).toBe(true));
  });
});
