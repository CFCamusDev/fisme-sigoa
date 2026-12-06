import { COURSE_LIST_PAGE_SIZE_DEFAULT } from '@sigoa/shared';
import type { ListCoursesParams } from '../api/list-courses';

export const courseKeys = {
  all: ['courses'] as const,
  byPlan: (studyPlanId: string) => [...courseKeys.all, studyPlanId] as const,
  list: (params: ListCoursesParams) =>
    [
      ...courseKeys.byPlan(params.studyPlanId),
      'list',
      { page: params.page ?? 1, pageSize: params.pageSize ?? COURSE_LIST_PAGE_SIZE_DEFAULT },
    ] as const,
};
