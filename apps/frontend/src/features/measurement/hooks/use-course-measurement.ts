import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import type { CourseMeasurementDetailResponseDto } from '@sigoa/shared';
import type { ApiError } from '@/lib/api-error';
import { getCourseMeasurement } from '../api/get-course-measurement';
import { measurementKeys } from './measurement-keys';

export function useCourseMeasurement(
  courseOfferingId: string,
  instrumentId: string,
): UseQueryResult<CourseMeasurementDetailResponseDto, ApiError> {
  return useQuery<CourseMeasurementDetailResponseDto, ApiError>({
    queryKey: measurementKeys.byInstrument(courseOfferingId, instrumentId),
    queryFn: () => getCourseMeasurement({ courseOfferingId, instrumentId }),
    enabled: courseOfferingId.length > 0 && instrumentId.length > 0,
    retry: (failureCount, error) => {
      if (error.status === 404 || error.status === 403) {
        return false;
      }
      return failureCount < 1;
    },
  });
}
