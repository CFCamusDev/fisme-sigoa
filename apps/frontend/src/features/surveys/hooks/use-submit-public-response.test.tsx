import { QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react';
import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { server } from '@/test/msw/server';
import { createTestQueryClient } from '@/test/render';
import { useSubmitPublicResponse } from './use-submit-public-response';

describe('useSubmitPublicResponse (HU-038, T-038-16)', () => {
  it('shares one request for concurrent submissions', async () => {
    let postCalls = 0;
    let releaseGate!: () => void;
    const gate = new Promise<void>((resolve) => {
      releaseGate = resolve;
    });

    server.use(
      http.post('*/public/surveys/tok-race-1/responses', async () => {
        postCalls += 1;
        await gate;
        return HttpResponse.json({ submitted: true }, { status: 201 });
      }),
    );

    const queryClient = createTestQueryClient();
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );

    const { result } = renderHook(() => useSubmitPublicResponse('INVITATION', 'tok-race-1'), {
      wrapper,
    });

    await act(async () => {
      const p1 = result.current.mutateAsync({
        declarationAccepted: true,
        answers: [{ questionId: 'q-1', scaleLevelId: 'lvl-1' }],
      });
      const p2 = result.current.mutateAsync({
        declarationAccepted: true,
        answers: [{ questionId: 'q-1', scaleLevelId: 'lvl-1' }],
      });
      releaseGate();
      const [r1, r2] = await Promise.all([p1, p2]);
      expect(r1).toEqual({ submitted: true });
      expect(r2).toEqual({ submitted: true });
    });

    expect(postCalls).toBe(1);
  });
});
