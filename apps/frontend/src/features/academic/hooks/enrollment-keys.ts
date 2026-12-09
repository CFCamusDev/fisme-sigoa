import { ENROLLMENT_LIST_PAGE_SIZE_DEFAULT } from '@sigoa/shared';
import type { ListEnrollmentsParams } from '../api/list-enrollments';

export const enrollmentKeys = {
  all: ['enrollments'] as const,
  byOffering: (courseOfferingId: string) => [...enrollmentKeys.all, courseOfferingId] as const,
  list: (params: ListEnrollmentsParams) =>
    [
      ...enrollmentKeys.byOffering(params.courseOfferingId),
      'list',
      { page: params.page ?? 1, pageSize: params.pageSize ?? ENROLLMENT_LIST_PAGE_SIZE_DEFAULT },
    ] as const,
};
