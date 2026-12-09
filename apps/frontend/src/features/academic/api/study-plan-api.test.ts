import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { server } from '@/test/msw/server';
import { listStudyPlans, markStudyPlanCurrent, registerStudyPlan } from './index';

const SAMPLE_PLAN = {
  id: 'sp-1',
  curriculumNumber: 4,
  version: 1,
  status: 'CURRENT' as const,
  createdAt: '2026-05-10T10:00:00.000Z',
  updatedAt: '2026-05-10T10:00:00.000Z',
};

describe('study-plan API client', () => {
  it('lists, registers and marks current parsing each response', async () => {
    server.use(
      http.get('*/study-plans', ({ request }) => {
        const url = new URL(request.url);
        return HttpResponse.json({
          items: [SAMPLE_PLAN],
          page: Number(url.searchParams.get('page') ?? 1),
          pageSize: Number(url.searchParams.get('pageSize') ?? 10),
          total: 1,
        });
      }),
      http.post('*/study-plans', () => HttpResponse.json(SAMPLE_PLAN, { status: 201 })),
      http.post('*/study-plans/sp-1/current', () =>
        HttpResponse.json({ ...SAMPLE_PLAN, updatedAt: '2026-05-12T12:00:00.000Z' }),
      ),
    );

    const listed = await listStudyPlans({ page: 1, pageSize: 10 });
    expect(listed.items).toEqual([SAMPLE_PLAN]);
    expect(listed.total).toBe(1);

    const created = await registerStudyPlan({
      curriculumNumber: 4,
      version: 1,
      makeCurrent: true,
    });
    expect(created).toEqual(SAMPLE_PLAN);

    const promoted = await markStudyPlanCurrent('sp-1');
    expect(promoted.id).toBe('sp-1');
    expect(promoted.status).toBe('CURRENT');
  });

  it('rejects an invalid response', async () => {
    server.use(
      http.get('*/study-plans', () =>
        HttpResponse.json({
          items: [{ id: '', curriculumNumber: 4 }],
          page: 1,
          pageSize: 10,
          total: 1,
        }),
      ),
    );

    await expect(listStudyPlans()).rejects.toThrow();
  });
});
