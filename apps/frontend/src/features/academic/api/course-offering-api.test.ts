import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { server } from '@/test/msw/server';
import {
  assignCourseOfferingTeacher,
  listAssignableTeachers,
  listCourseOfferings,
  listMyCourses,
  openCourseOffering,
} from './index';

const SAMPLE_OFFERING = {
  id: 'off-1',
  course: {
    id: 'course-1',
    code: 'SI-301',
    name: 'Gobierno de TI',
    cycle: 6,
    credits: 4,
  },
  semester: { id: 'sem-1', code: '2026-II' },
  group: 'A',
  teacher: { id: 'teacher-1', fullName: 'Ana Torres' },
  updatedAt: '2026-08-01T10:00:00.000Z',
};

describe('course offerings API client', () => {
  it('lists course offerings by semester', async () => {
    server.use(
      http.get('*/course-offerings', ({ request }) => {
        const url = new URL(request.url);
        expect(url.searchParams.get('semesterId')).toBe('sem-1');
        return HttpResponse.json({
          items: [SAMPLE_OFFERING],
          total: 1,
          page: Number(url.searchParams.get('page') ?? 1),
          pageSize: Number(url.searchParams.get('pageSize') ?? 20),
        });
      }),
    );

    const res = await listCourseOfferings({ semesterId: 'sem-1', page: 2, pageSize: 10 });
    expect(res).toEqual({
      items: [SAMPLE_OFFERING],
      total: 1,
      page: 2,
      pageSize: 10,
    });
  });

  it('opens a course offering', async () => {
    server.use(
      http.post('*/course-offerings', () => HttpResponse.json(SAMPLE_OFFERING, { status: 201 })),
    );

    const created = await openCourseOffering({
      courseId: 'course-1',
      semesterId: 'sem-1',
      group: 'A',
      teacherId: 'teacher-1',
    });
    expect(created).toEqual(SAMPLE_OFFERING);
  });

  it('assigns a teacher to an offering', async () => {
    server.use(
      http.patch('*/course-offerings/off-1/teacher', () => HttpResponse.json(SAMPLE_OFFERING)),
    );

    const updated = await assignCourseOfferingTeacher({
      courseOfferingId: 'off-1',
      data: { teacherId: 'teacher-1' },
    });
    expect(updated).toEqual(SAMPLE_OFFERING);
  });

  it('lists my courses', async () => {
    server.use(
      http.get('*/my-courses', () =>
        HttpResponse.json({
          items: [SAMPLE_OFFERING],
          total: 1,
          page: 1,
          pageSize: 20,
        }),
      ),
    );

    const res = await listMyCourses();
    expect(res.items).toHaveLength(1);
    expect(res.total).toBe(1);
  });

  it('lists assignable teachers', async () => {
    server.use(
      http.get('*/course-offerings/teachers', () =>
        HttpResponse.json({
          items: [{ id: 'teacher-1', fullName: 'Ana Torres' }],
          total: 1,
          page: 1,
          pageSize: 20,
        }),
      ),
    );

    const res = await listAssignableTeachers();
    expect(res.items).toEqual([{ id: 'teacher-1', fullName: 'Ana Torres' }]);
  });
});
