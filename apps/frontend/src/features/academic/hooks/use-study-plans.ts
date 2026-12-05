import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import type { StudyPlanListResponse } from '@sigoa/shared';
import type { ApiError } from '@/lib/api-error';
import { listStudyPlans, type ListStudyPlansParams } from '../api/list-study-plans';
import { studyPlanKeys } from './study-plan-keys';

export function useStudyPlans(
  params: ListStudyPlansParams = {},
): UseQueryResult<StudyPlanListResponse, ApiError> {
  return useQuery<StudyPlanListResponse, ApiError>({
    queryKey: studyPlanKeys.list(params),
    queryFn: () => listStudyPlans(params),
  });
}
