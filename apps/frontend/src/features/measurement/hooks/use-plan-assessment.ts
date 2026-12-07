import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import type { PlanAssessmentViewDto } from '@sigoa/shared';
import type { ApiError } from '@/lib/api-error';
import { getPlanAssessment } from '../api/get-plan-assessment';
import { planAssessmentKeys } from './plan-assessment-keys';

export function usePlanAssessment(
  executionId: string,
): UseQueryResult<PlanAssessmentViewDto, ApiError> {
  return useQuery<PlanAssessmentViewDto, ApiError>({
    queryKey: planAssessmentKeys.byExecution(executionId),
    queryFn: () => getPlanAssessment(executionId),
    enabled: Boolean(executionId),
  });
}
