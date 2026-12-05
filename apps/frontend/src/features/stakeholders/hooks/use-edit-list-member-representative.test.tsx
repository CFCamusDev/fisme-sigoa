import { act, renderHook } from '@testing-library/react';
import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { QueryClientProvider } from '@tanstack/react-query';
import { server } from '@/test/msw/server';
import { createTestQueryClient } from '@/test/render';
import { EMPLOYER_LIST_MEMBER } from '../test/stakeholder-lists-fixtures';
import { useEditListMemberRepresentative } from './use-edit-list-member-representative';

describe('useEditListMemberRepresentative (HU-091, T-091-17)', () => {
  it('sends a single patch for repeated submissions', async () => {
    let releaseGate!: () => void;
    const gate = new Promise<void>((resolve) => {
      releaseGate = resolve;
    });
    let patchCalls = 0;

    server.use(
      http.patch('*/stakeholder-lists/:id/members/:memberId/representative', async () => {
        patchCalls += 1;
        await gate;
        return HttpResponse.json(EMPLOYER_LIST_MEMBER);
      }),
    );

    const queryClient = createTestQueryClient();
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );

    const { result } = renderHook(() => useEditListMemberRepresentative(), { wrapper });

    await act(async () => {
      const pending = Promise.all([
        result.current.mutateAsync({
          listId: 'list-emp-2027',
          memberId: 'mem-emp-1',
          representative: 'Carlos Mendoza',
          representativeDni: '70000001',
        }),
        result.current.mutateAsync({
          listId: 'list-emp-2027',
          memberId: 'mem-emp-1',
          representative: 'Carlos Mendoza',
          representativeDni: '70000001',
        }),
      ]);
      releaseGate();
      const [first, second] = await pending;
      expect(first).toEqual(second);
    });

    expect(patchCalls).toBe(1);
  });
});
