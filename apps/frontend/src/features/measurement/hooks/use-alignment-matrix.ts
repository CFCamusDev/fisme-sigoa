import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import type { AlignmentMatrixViewDto } from '@sigoa/shared';
import type { ApiError } from '@/lib/api-error';
import { getAlignmentMatrix } from '../api/get-alignment-matrix';
import { alignmentMatrixKeys } from './alignment-matrix-keys';

export function useAlignmentMatrix(
  studyPlanId: string,
): UseQueryResult<AlignmentMatrixViewDto, ApiError> {
  return useQuery<AlignmentMatrixViewDto, ApiError>({
    queryKey: alignmentMatrixKeys.byStudyPlan(studyPlanId),
    queryFn: () => getAlignmentMatrix(studyPlanId),
    enabled: Boolean(studyPlanId),
  });
}
