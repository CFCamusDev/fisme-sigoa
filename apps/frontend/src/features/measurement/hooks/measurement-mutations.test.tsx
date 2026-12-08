import { StrictMode, type ReactNode } from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { HttpResponse, http } from 'msw';
import { describe, expect, it, vi } from 'vitest';
import { server } from '@/test/msw/server';
import { createTestQueryClient } from '@/test/render';
import { measurementKeys } from './measurement-keys';
import { useInitiateMeasurement } from './use-initiate-measurement';
import { useMarkNotEvaluated } from './use-mark-not-evaluated';
import { useRegisterScores } from './use-register-scores';

function createGate() {
  let release!: () => void;
  const promise = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { promise, release };
}

const SAMPLE_RECORD_RESPONSE = {
  id: 'rec-1',
  measurementId: 'meas-1',
  studentId: 'stu-1',
  status: 'EVALUATED' as const,
  notEvaluatedReason: null,
  notEvaluatedDetail: null,
  teacherComment: 'Buen trabajo',
  scores: [{ criterionId: 'crit-1', levelId: 'lvl-1', score: 16 }],
  indicatorResults: [
    {
      indicatorId: 'ind-1',
      code: 'ID01',
      attributeId: 'ag-1',
      rawScore: 16,
      maxScore: 20,
      normalizedScore: 16,
      achieved: true,
    },
  ],
  threshold: 14,
  updatedAt: '2026-12-08T10:00:00.000Z',
};

describe('measurement mutation hooks', () => {
  it('parses shared schemas and invalidates measurementKeys on success and 404/409', async () => {
    let conflictMode = false;

    server.use(
      http.post('*/course-offerings/co-1/measurements', () => {
        if (conflictMode) {
          return HttpResponse.json(
            { error: { code: 'CONFLICT', message: 'Sin estudiantes', requestId: 'req-1' } },
            { status: 409 },
          );
        }
        return HttpResponse.json(
          {
            measurement: {
              id: 'meas-1',
              courseOfferingId: 'co-1',
              instrumentId: 'inst-1',
              status: 'IN_PROGRESS',
              createdAt: '2026-12-08T10:00:00.000Z',
            },
            created: true,
            studentsLoaded: 10,
            studentsTotal: 10,
          },
          { status: 201 },
        );
      }),
      http.put('*/measurements/meas-1/records/stu-1', () => {
        if (conflictMode) {
          return HttpResponse.json(
            { error: { code: 'NOT_FOUND', message: 'No encontrado', requestId: 'req-2' } },
            { status: 404 },
          );
        }
        return HttpResponse.json(SAMPLE_RECORD_RESPONSE);
      }),
      http.post('*/measurements/meas-1/records/stu-1/not-evaluated', () => {
        return HttpResponse.json({
          ...SAMPLE_RECORD_RESPONSE,
          status: 'NOT_EVALUATED',
          notEvaluatedReason: 'DID_NOT_SUBMIT',
          scores: [],
          indicatorResults: [],
        });
      }),
    );

    const queryClient = createTestQueryClient();
    const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries');
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );

    const { result } = renderHook(
      () => ({
        initiate: useInitiateMeasurement(),
        register: useRegisterScores(),
        markNotEval: useMarkNotEvaluated(),
      }),
      { wrapper },
    );

    await act(async () => {
      const initiated = await result.current.initiate.mutateAsync({
        courseOfferingId: 'co-1',
        instrumentId: 'inst-1',
      });
      expect(initiated.created).toBe(true);
      expect(initiated.studentsLoaded).toBe(10);
    });

    expect(invalidateSpy).toHaveBeenCalledWith({
      queryKey: measurementKeys.detail('meas-1'),
    });

    await act(async () => {
      const saved = await result.current.register.mutateAsync({
        measurementId: 'meas-1',
        studentId: 'stu-1',
        scores: [{ criterionId: 'crit-1', levelId: 'lvl-1' }],
        teacherComment: 'Buen trabajo',
      });
      expect(saved.status).toBe('EVALUATED');
    });

    await act(async () => {
      const marked = await result.current.markNotEval.mutateAsync({
        measurementId: 'meas-1',
        studentId: 'stu-1',
        reason: 'DID_NOT_SUBMIT',
      });
      expect(marked.status).toBe('NOT_EVALUATED');
    });

    invalidateSpy.mockClear();
    conflictMode = true;

    await act(async () => {
      await expect(
        result.current.initiate.mutateAsync({
          courseOfferingId: 'co-1',
          instrumentId: 'inst-1',
        }),
      ).rejects.toThrow();
    });
    expect(invalidateSpy).toHaveBeenCalledWith({
      queryKey: measurementKeys.byOffering('co-1'),
    });

    invalidateSpy.mockClear();
    await act(async () => {
      await expect(
        result.current.register.mutateAsync({
          measurementId: 'meas-1',
          studentId: 'stu-1',
          scores: [{ criterionId: 'crit-1', levelId: 'lvl-1' }],
        }),
      ).rejects.toThrow();
    });
    expect(invalidateSpy).toHaveBeenCalledWith({
      queryKey: measurementKeys.detail('meas-1'),
    });
  });

  it('sends a single request for repeated identical clicks under StrictMode', async () => {
    let initiateCount = 0;
    let registerCount = 0;
    let markCount = 0;
    const initiateGate = createGate();
    const registerGate = createGate();
    const markGate = createGate();

    server.use(
      http.post('*/course-offerings/co-1/measurements', async () => {
        initiateCount += 1;
        await initiateGate.promise;
        return HttpResponse.json({
          measurement: {
            id: 'meas-1',
            courseOfferingId: 'co-1',
            instrumentId: 'inst-1',
            status: 'IN_PROGRESS',
            createdAt: '2026-12-08T10:00:00.000Z',
          },
          created: true,
          studentsLoaded: 5,
          studentsTotal: 5,
        });
      }),
      http.put('*/measurements/meas-1/records/stu-1', async () => {
        registerCount += 1;
        await registerGate.promise;
        return HttpResponse.json(SAMPLE_RECORD_RESPONSE);
      }),
      http.post('*/measurements/meas-1/records/stu-1/not-evaluated', async () => {
        markCount += 1;
        await markGate.promise;
        return HttpResponse.json({
          ...SAMPLE_RECORD_RESPONSE,
          status: 'NOT_EVALUATED',
          notEvaluatedReason: 'DISABLED',
          scores: [],
          indicatorResults: [],
        });
      }),
    );

    const queryClient = createTestQueryClient();
    const wrapper = ({ children }: { children: ReactNode }) => (
      <StrictMode>
        <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
      </StrictMode>
    );

    const { result } = renderHook(
      () => ({
        initiate: useInitiateMeasurement(),
        register: useRegisterScores(),
        markNotEval: useMarkNotEvaluated(),
      }),
      { wrapper },
    );

    // 1) InitiateMeasurement
    const initPromises = [
      result.current.initiate.mutateAsync({ courseOfferingId: 'co-1', instrumentId: 'inst-1' }),
      result.current.initiate.mutateAsync({ courseOfferingId: 'co-1', instrumentId: 'inst-1' }),
    ];
    await waitFor(() => expect(initiateCount).toBe(1));
    initiateGate.release();
    await act(async () => {
      const responses = await Promise.all(initPromises);
      expect(responses[0]).toEqual(responses[1]);
    });
    expect(initiateCount).toBe(1);

    // 2) RegisterScores
    const regPromises = [
      result.current.register.mutateAsync({
        measurementId: 'meas-1',
        studentId: 'stu-1',
        scores: [{ criterionId: 'crit-1', levelId: 'lvl-1' }],
      }),
      result.current.register.mutateAsync({
        measurementId: 'meas-1',
        studentId: 'stu-1',
        scores: [{ criterionId: 'crit-1', levelId: 'lvl-1' }],
      }),
    ];
    await waitFor(() => expect(registerCount).toBe(1));
    registerGate.release();
    await act(async () => {
      const responses = await Promise.all(regPromises);
      expect(responses[0]).toEqual(responses[1]);
    });
    expect(registerCount).toBe(1);

    // 3) MarkNotEvaluated
    const markPromises = [
      result.current.markNotEval.mutateAsync({
        measurementId: 'meas-1',
        studentId: 'stu-1',
        reason: 'DISABLED',
      }),
      result.current.markNotEval.mutateAsync({
        measurementId: 'meas-1',
        studentId: 'stu-1',
        reason: 'DISABLED',
      }),
    ];
    await waitFor(() => expect(markCount).toBe(1));
    markGate.release();
    await act(async () => {
      const responses = await Promise.all(markPromises);
      expect(responses[0]).toEqual(responses[1]);
    });
    expect(markCount).toBe(1);
  });

  it('sends separate requests for different content', async () => {
    let registerCount = 0;
    const gate = createGate();

    server.use(
      http.put('*/measurements/meas-1/records/stu-1', async () => {
        registerCount += 1;
        await gate.promise;
        return HttpResponse.json(SAMPLE_RECORD_RESPONSE);
      }),
    );

    const queryClient = createTestQueryClient();
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );

    const { result } = renderHook(() => useRegisterScores(), { wrapper });

    const promises = [
      result.current.mutateAsync({
        measurementId: 'meas-1',
        studentId: 'stu-1',
        scores: [{ criterionId: 'crit-1', levelId: 'lvl-1' }],
      }),
      result.current.mutateAsync({
        measurementId: 'meas-1',
        studentId: 'stu-1',
        scores: [{ criterionId: 'crit-1', levelId: 'lvl-2' }],
      }),
    ];

    await waitFor(() => expect(registerCount).toBe(2));
    gate.release();
    await act(async () => {
      await Promise.all(promises);
    });
    expect(registerCount).toBe(2);
  });
});
