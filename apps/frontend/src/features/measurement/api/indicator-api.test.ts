import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { server } from '@/test/msw/server';
import { defineIndicators, getIndicatorMapping } from './index';

const SAMPLE_MAPPING = {
  attributeId: 'attr-1',
  indicators: [
    {
      id: 'ind-1',
      code: 'ID01',
      calculationMode: 'SUM' as const,
      attributeId: 'attr-1',
      criterionIds: ['crit-1'],
      maxScore: 4,
    },
  ],
  unmappedCriterionIds: [],
  complete: true,
  availableAttributes: [{ id: 'attr-1', code: 'AG-C01', name: 'Atributo 1' }],
};

describe('indicator mapping API client (HU-056, T-056-10)', () => {
  it('encodes the instrument id and parses valid responses with the shared schemas', async () => {
    let seenGetPath = '';
    let seenPutPath = '';

    server.use(
      http.get('*/instruments/:id/indicators', ({ request }) => {
        seenGetPath = new URL(request.url).pathname;
        return HttpResponse.json(SAMPLE_MAPPING);
      }),
      http.put('*/instruments/:id/indicators', ({ request }) => {
        seenPutPath = new URL(request.url).pathname;
        return HttpResponse.json({ mapping: SAMPLE_MAPPING, changed: true });
      }),
    );

    const loaded = await getIndicatorMapping('inst/1');
    expect(seenGetPath).toBe('/instruments/inst%2F1/indicators');
    expect(loaded.complete).toBe(true);
    expect(loaded.indicators[0]?.code).toBe('ID01');

    const saved = await defineIndicators({
      instrumentId: 'inst/1',
      payload: { mode: 'ONE_TO_ONE', attributeId: 'attr-1' },
    });
    expect(seenPutPath).toBe('/instruments/inst%2F1/indicators');
    expect(saved.changed).toBe(true);
    expect(saved.mapping.indicators).toHaveLength(1);
  });

  it('rejects malformed server payloads', async () => {
    server.use(
      http.get('*/instruments/inst-1/indicators', () =>
        HttpResponse.json({
          ...SAMPLE_MAPPING,
          indicators: [{ ...SAMPLE_MAPPING.indicators[0], code: 'BAD' }],
        }),
      ),
      http.put('*/instruments/inst-1/indicators', () =>
        HttpResponse.json({ mapping: SAMPLE_MAPPING }),
      ),
    );

    await expect(getIndicatorMapping('inst-1')).rejects.toThrow();
    await expect(
      defineIndicators({
        instrumentId: 'inst-1',
        payload: { mode: 'ONE_TO_ONE', attributeId: 'attr-1' },
      }),
    ).rejects.toThrow();
  });
});
