import { describe, expect, it } from 'vitest';

import {
  assignTeacherRequestSchema,
  assignableTeacherListQuerySchema,
  courseOfferingListQuerySchema,
  courseOfferingParamsSchema,
  courseOfferingSchema,
  myCoursesQuerySchema,
  openCourseOfferingRequestSchema,
} from './course-offerings.js';

describe('course-offerings schemas', () => {
  it('accepts valid openCourseOffering payloads including optional and null teacherId', () => {
    expect(
      openCourseOfferingRequestSchema.parse({
        courseId: 'course-1',
        semesterId: 'sem-1',
      }),
    ).toEqual({
      courseId: 'course-1',
      semesterId: 'sem-1',
    });

    expect(
      openCourseOfferingRequestSchema.parse({
        courseId: 'course-1',
        semesterId: 'sem-1',
        group: ' B1 ',
        teacherId: null,
      }),
    ).toEqual({
      courseId: 'course-1',
      semesterId: 'sem-1',
      group: 'B1',
      teacherId: null,
    });
  });

  it('rejects out-of-bounds group, empty ids, excessive lengths and unknown fields', () => {
    expect(
      openCourseOfferingRequestSchema.safeParse({
        courseId: '',
        semesterId: 'sem-1',
      }).success,
    ).toBe(false);

    expect(
      openCourseOfferingRequestSchema.safeParse({
        courseId: 'a'.repeat(65),
        semesterId: 'sem-1',
      }).success,
    ).toBe(false);

    expect(
      openCourseOfferingRequestSchema.safeParse({
        courseId: 'course-1',
        semesterId: 'sem-1',
        group: 'GRUPO123456',
      }).success,
    ).toBe(false);

    expect(
      openCourseOfferingRequestSchema.safeParse({
        courseId: 'course-1',
        semesterId: 'sem-1',
        group: 'A-1',
      }).success,
    ).toBe(false);

    expect(
      openCourseOfferingRequestSchema.safeParse({
        courseId: 'course-1',
        semesterId: 'sem-1',
        extraField: true,
      }).success,
    ).toBe(false);
  });

  it('validates assignTeacherRequestSchema and courseOfferingParamsSchema', () => {
    expect(assignTeacherRequestSchema.parse({ teacherId: 'usr-1' })).toEqual({
      teacherId: 'usr-1',
    });
    expect(assignTeacherRequestSchema.safeParse({ teacherId: '' }).success).toBe(false);
    expect(assignTeacherRequestSchema.safeParse({ teacherId: 'usr-1', extra: 1 }).success).toBe(
      false,
    );

    expect(courseOfferingParamsSchema.parse({ id: 'off-1' })).toEqual({ id: 'off-1' });
    expect(courseOfferingParamsSchema.safeParse({ id: '   ' }).success).toBe(false);
  });

  it('validates pagination and out-of-range page/pageSize on query schemas', () => {
    expect(myCoursesQuerySchema.parse({})).toEqual({ page: 1, pageSize: 20 });
    expect(myCoursesQuerySchema.safeParse({ page: 0 }).success).toBe(false);
    expect(myCoursesQuerySchema.safeParse({ pageSize: 101 }).success).toBe(false);
    expect(myCoursesQuerySchema.safeParse({ extra: 'x' }).success).toBe(false);

    expect(courseOfferingListQuerySchema.safeParse({}).success).toBe(false);
    expect(courseOfferingListQuerySchema.parse({ semesterId: 'sem-1' })).toEqual({
      semesterId: 'sem-1',
      page: 1,
      pageSize: 20,
    });

    expect(assignableTeacherListQuerySchema.parse({})).toEqual({ page: 1, pageSize: 20 });
  });

  it('parses courseOfferingSchema with null teacher and populated teacher', () => {
    const base = {
      id: 'off-1',
      course: {
        id: 'course-1',
        code: 'SI-301',
        name: 'Gobierno de TI',
        cycle: 6,
        credits: 4,
      },
      semester: {
        id: 'sem-1',
        code: '2026-II',
      },
      group: 'A',
      teacher: null,
      updatedAt: '2026-08-01T10:00:00.000Z',
    };

    expect(courseOfferingSchema.parse(base)).toEqual(base);
    expect(
      courseOfferingSchema.parse({
        ...base,
        teacher: { id: 'usr-1', fullName: 'Ana Torres' },
      }).teacher,
    ).toEqual({ id: 'usr-1', fullName: 'Ana Torres' });
  });
});
