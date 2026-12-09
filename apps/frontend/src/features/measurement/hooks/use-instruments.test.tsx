import { QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { server } from '@/test/msw/server';
import { createTestQueryClient } from '@/test/render';
import { useIndicatorMapping } from './use-indicator-mapping';
import { useInstrument } from './use-instrument';
import { useOfferingInstruments } from './use-instruments';
import { useSaveInstrumentCriteria } from './use-save-instrument-criteria';

const SAMPLE_INSTRUMENT = {
  id: 'inst-1',
  courseOfferingId: 'co-1',
  exampleCode: null,
  type: 'CHECKLIST' as const,
  title: 'Lista de cotejo',
  version: 1,
  status: 'DRAFT' as const,
  maxScore: 2,
  sourceInstrumentId: null,
  observation: null,
  criteria: [],
  createdAt: '2026-12-07T00:00:00.000Z',
  updatedAt: '2026-12-07T00:00:00.000Z',
};

describe('instrument hooks (HU-055, T-055-17)', () => {
  it('invalidates the instrument queries after saving and after a 409 without retrying', async () => {
    let detailCalls = 0;
    let listCalls = 0;
    let mappingCalls = 0;
    let putCalls = 0;
    let mode: 'ok' | 'conflict' = 'ok';

    server.use(
      http.get('*/instruments/inst-1', () => {
        detailCalls += 1;
        return HttpResponse.json({ instrument: SAMPLE_INSTRUMENT });
      }),
      http.get('*/instruments/inst-1/indicators', () => {
        mappingCalls += 1;
        return HttpResponse.json({
          attributeId: null,
          indicators: [],
          unmappedCriterionIds: ['crit-1'],
          complete: false,
          availableAttributes: [],
        });
      }),
      http.get('*/instruments', () => {
        listCalls += 1;
        return HttpResponse.json({
          courseOffering: { id: 'co-1', courseName: 'Tesis II', semesterCode: '2026-II' },
          items: [],
          total: 0,
          page: 1,
          pageSize: 20,
        });
      }),
      http.put('*/instruments/inst-1/criteria', () => {
        putCalls += 1;
        if (mode === 'conflict') {
          return HttpResponse.json(
            {
              error: {
                code: 'CONFLICT',
                message: 'El instrumento ya fue aprobado',
                requestId: 'req-1',
              },
            },
            { status: 409 },
          );
        }
        return HttpResponse.json({ instrument: SAMPLE_INSTRUMENT, changed: true });
      }),
    );

    const queryClient = createTestQueryClient();
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );

    const { result } = renderHook(
      () => ({
        detail: useInstrument('inst-1'),
        list: useOfferingInstruments('co-1'),
        mapping: useIndicatorMapping('inst-1'),
        save: useSaveInstrumentCriteria('inst-1', 'co-1'),
      }),
      { wrapper },
    );

    await waitFor(() => {
      expect(result.current.detail.isSuccess).toBe(true);
      expect(result.current.list.isSuccess).toBe(true);
      expect(result.current.mapping.isSuccess).toBe(true);
    });
    expect(detailCalls).toBe(1);
    expect(listCalls).toBe(1);
    expect(mappingCalls).toBe(1);

    await act(async () => {
      await result.current.save.mutateAsync({
        instrumentId: 'inst-1',
        criteria: [
          {
            description: 'Ítem 1',
            levels: [
              { label: 'Sí', descriptor: '', score: 2 },
              { label: 'No', descriptor: '', score: 0 },
            ],
          },
        ],
      });
    });

    await waitFor(() => {
      expect(detailCalls).toBe(2);
      expect(listCalls).toBe(2);
      expect(mappingCalls).toBe(2);
    });

    mode = 'conflict';
    await act(async () => {
      await expect(
        result.current.save.mutateAsync({
          instrumentId: 'inst-1',
          criteria: [
            {
              description: 'Ítem 1',
              levels: [
                { label: 'Sí', descriptor: '', score: 2 },
                { label: 'No', descriptor: '', score: 0 },
              ],
            },
          ],
        }),
      ).rejects.toThrow();
    });

    expect(putCalls).toBe(2);
    await waitFor(() => {
      expect(detailCalls).toBe(3);
      expect(listCalls).toBe(3);
    });
  });
});
