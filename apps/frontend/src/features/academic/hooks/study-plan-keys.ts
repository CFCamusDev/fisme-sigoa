import type { ListStudyPlansParams } from '../api/list-study-plans';

export const studyPlanKeys = {
  all: ['study-plans'] as const,
  list: (params: ListStudyPlansParams = {}) =>
    [
      ...studyPlanKeys.all,
      'list',
      { page: params.page ?? 1, pageSize: params.pageSize ?? 10 },
    ] as const,
};
