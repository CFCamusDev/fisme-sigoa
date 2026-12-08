import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { server } from '@/test/msw/server';
import {
  copyInstrument,
  createInstrument,
  getInstrument,
  listInstruments,
  saveInstrumentCriteria,
} from './index';

const SAMPLE_INSTRUMENT = {
  id: 'inst-1',
  courseOfferingId: 'co-1',
  exampleCode: null,
  type: 'RUBRIC' as const,
  title: 'Rúbrica de Tesis II',
  version: 1,
  status: 'DRAFT' as const,
  maxScore: 20,
  sourceInstrumentId: null,
  observation: null,
  criteria: [
    {
      id: 'crit-1',
      order: 1,
      description: 'Criterio 1',
      levels: [
        { id: 'lvl-1', order: 1, label: 'Excelente', descriptor: 'Sobresaliente', score: 4 },
        { id: 'lvl-2', order: 2, label: 'No evidencia', descriptor: 'Sin evidencia', score: 0 },
      ],
    },
  ],
  createdAt: '2026-12-07T00:00:00.000Z',
  updatedAt: '2026-12-07T00:00:00.000Z',
};

describe('instrument API client (HU-055, T-055-17)', () => {
  it('parses each response with its shared schema', async () => {
    server.use(
      http.post('*/instruments', () => HttpResponse.json({ instrument: SAMPLE_INSTRUMENT })),
      http.get('*/instruments/inst-1', () => HttpResponse.json({ instrument: SAMPLE_INSTRUMENT })),
      http.put('*/instruments/inst-1/criteria', () =>
        HttpResponse.json({ instrument: SAMPLE_INSTRUMENT, changed: true }),
      ),
      http.post('*/instruments/inst-1/copy', () =>
        HttpResponse.json({ instrument: SAMPLE_INSTRUMENT }),
      ),
      http.get('*/instruments', () =>
        HttpResponse.json({
          courseOffering: { id: 'co-1', courseName: 'Tesis II', semesterCode: '2026-II' },
          items: [
            {
              id: 'inst-1',
              type: 'RUBRIC',
              title: 'Rúbrica de Tesis II',
              version: 1,
              status: 'DRAFT',
              maxScore: 20,
              exampleCode: null,
              criteriaCount: 1,
              updatedAt: '2026-12-07T00:00:00.000Z',
            },
          ],
          total: 1,
          page: 1,
          pageSize: 20,
        }),
      ),
    );

    const created = await createInstrument({
      courseOfferingId: 'co-1',
      type: 'RUBRIC',
      title: 'Rúbrica de Tesis II',
    });
    expect(created.id).toBe('inst-1');

    const loaded = await getInstrument('inst-1');
    expect(loaded.maxScore).toBe(20);

    const saved = await saveInstrumentCriteria({
      instrumentId: 'inst-1',
      criteria: [
        {
          description: 'Criterio 1',
          levels: [
            { label: 'Excelente', descriptor: 'Sobresaliente', score: 4 },
            { label: 'No evidencia', descriptor: 'Sin evidencia', score: 0 },
          ],
        },
      ],
    });
    expect(saved.changed).toBe(true);

    const copied = await copyInstrument({
      sourceInstrumentId: 'inst-1',
      courseOfferingId: 'co-1',
    });
    expect(copied.id).toBe('inst-1');

    const list = await listInstruments({ courseOfferingId: 'co-1' });
    expect(list.items).toHaveLength(1);
    expect(list.courseOffering?.courseName).toBe('Tesis II');
  });

  it('encodes the identifiers in the url', async () => {
    const requestedUrls: string[] = [];

    server.use(
      http.get('*/instruments/*', ({ request }) => {
        requestedUrls.push(new URL(request.url).pathname);
        return HttpResponse.json({ instrument: SAMPLE_INSTRUMENT });
      }),
      http.put('*/instruments/*/criteria', ({ request }) => {
        requestedUrls.push(new URL(request.url).pathname);
        return HttpResponse.json({ instrument: SAMPLE_INSTRUMENT, changed: true });
      }),
      http.post('*/instruments/*/copy', ({ request }) => {
        requestedUrls.push(new URL(request.url).pathname);
        return HttpResponse.json({ instrument: SAMPLE_INSTRUMENT });
      }),
    );

    await getInstrument('id/con espacio');
    await saveInstrumentCriteria({ instrumentId: 'id?2', criteria: [] });
    await copyInstrument({ sourceInstrumentId: 'id#3', courseOfferingId: 'co-1' });

    expect(requestedUrls).toEqual([
      '/instruments/id%2Fcon%20espacio',
      '/instruments/id%3F2/criteria',
      '/instruments/id%233/copy',
    ]);
  });

  it('rejects a response that does not match the schema', async () => {
    server.use(
      http.get('*/instruments/inst-1', () =>
        HttpResponse.json({ instrument: { id: 'inst-1', invalid: true } }),
      ),
    );

    await expect(getInstrument('inst-1')).rejects.toThrow();
  });
});
