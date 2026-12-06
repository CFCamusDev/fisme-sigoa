import { COURSE_OFFERING_PAGE_SIZE_DEFAULT } from '@sigoa/shared';
import type { ListAssignableTeachersParams } from '../api/list-assignable-teachers';
import type { ListCourseOfferingsParams } from '../api/list-course-offerings';
import type { ListMyCoursesParams } from '../api/list-my-courses';

export const courseOfferingKeys = {
  all: ['course-offerings'] as const,
  bySemester: (semesterId: string) => [...courseOfferingKeys.all, semesterId] as const,
  list: (params: ListCourseOfferingsParams) =>
    [
      ...courseOfferingKeys.bySemester(params.semesterId),
      'list',
      {
        page: params.page ?? 1,
        pageSize: params.pageSize ?? COURSE_OFFERING_PAGE_SIZE_DEFAULT,
      },
    ] as const,
  myCoursesAll: ['my-courses'] as const,
  myCoursesList: (params: ListMyCoursesParams = {}) =>
    [
      ...courseOfferingKeys.myCoursesAll,
      'list',
      {
        semesterId: params.semesterId ?? null,
        page: params.page ?? 1,
        pageSize: params.pageSize ?? COURSE_OFFERING_PAGE_SIZE_DEFAULT,
      },
    ] as const,
  teachersAll: ['assignable-teachers'] as const,
  teachersList: (params: ListAssignableTeachersParams = {}) =>
    [
      ...courseOfferingKeys.teachersAll,
      'list',
      {
        page: params.page ?? 1,
        pageSize: params.pageSize ?? COURSE_OFFERING_PAGE_SIZE_DEFAULT,
      },
    ] as const,
};
