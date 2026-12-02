import { StrictMode } from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { server } from '@/test/msw/server';
import { createTestQueryClient } from '@/test/render';
import { useSurveyInvitations } from './use-invitations';
import { useSendInvitations } from './use-send-invitations';

describe('invitations query hooks (HU-036, T-036-16)', () => {
  const sampleInvitation = {
    id: 'inv-1',
    surveyId: 'survey-1',
    listMemberId: 'mem-1',
    fullName: 'Ana Torres',
    status: 'SENT' as const,
    expiresAt: '2026-12-08T10:00:00.000Z',
    sentAt: '2026-12-01T10:00:00.000Z',
    sendCount: 1,
    answeredAt: null,
    revokedAt: null,
  };

  it('emits a single listing request under StrictMode', async () => {
    let getCalls = 0;
    server.use(
      http.get('*/surveys/survey-1/invitations', () => {
        getCalls += 1;
        return HttpResponse.json(
          { items: [sampleInvitation], total: 1, page: 1, pageSize: 20 },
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

    const { result } = renderHook(
      () => useSurveyInvitations('survey-1', { page: 1, pageSize: 20 }),
      { wrapper },
    );

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(getCalls).toBe(1);
    expect(result.current.data?.items).toHaveLength(1);
  });

  it('shares one in-flight request for repeated sends', async () => {
    let postCalls = 0;
    let releaseGate!: () => void;
    const gate = new Promise<void>((resolve) => {
      releaseGate = resolve;
    });

    server.use(
      http.post('*/surveys/survey-1/invitations', async () => {
        postCalls += 1;
        await gate;
        return HttpResponse.json(
          { created: 2, skippedExisting: 0, withoutEmail: 0, failed: 0, rotated: 0, skipped: 0 },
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

    const { result } = renderHook(() => useSendInvitations('survey-1'), { wrapper });

    await act(async () => {
      const p1 = result.current.mutateAsync();
      const p2 = result.current.mutateAsync();
      releaseGate();
      const [r1, r2] = await Promise.all([p1, p2]);
      expect(r1).toEqual(r2);
    });

    expect(postCalls).toBe(1);
  });

  it('invalidates the list after a mutation', async () => {
    let getCalls = 0;
    server.use(
      http.get('*/surveys/survey-1/invitations', () => {
        getCalls += 1;
        return HttpResponse.json(
          { items: [sampleInvitation], total: 1, page: 1, pageSize: 20 },
          { status: 200 },
        );
      }),
      http.post('*/surveys/survey-1/invitations', () =>
        HttpResponse.json(
          { created: 1, skippedExisting: 0, withoutEmail: 0, failed: 0, rotated: 0, skipped: 0 },
          { status: 200 },
        ),
      ),
    );

    const queryClient = createTestQueryClient();
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );

    const { result: listHook } = renderHook(
      () => useSurveyInvitations('survey-1', { page: 1, pageSize: 20 }),
      { wrapper },
    );
    await waitFor(() => expect(listHook.current.isSuccess).toBe(true));
    expect(getCalls).toBe(1);

    const { result: sendHook } = renderHook(() => useSendInvitations('survey-1'), { wrapper });
    await act(async () => {
      await sendHook.current.mutateAsync();
    });

    await waitFor(() => expect(getCalls).toBe(2));
  });
});
