import { useMutation, useQueryClient, type UseMutationResult } from '@tanstack/react-query';
import type {
  AttributeResultsResponseDto,
  RecalculateAttributeResultsRequestDto,
} from '@sigoa/shared';
import type { ApiError } from '@/lib/api-error';
import { recalculateAttributeResults } from '../api/recalculate-attribute-results';
import { resultsKeys } from './results-keys';

export function useRecalculateAttributeResults(): UseMutationResult<
  AttributeResultsResponseDto,
  ApiError,
  RecalculateAttributeResultsRequestDto
> {
  const queryClient = useQueryClient();

  return useMutation<AttributeResultsResponseDto, ApiError, RecalculateAttributeResultsRequestDto>({
    mutationFn: recalculateAttributeResults,
    retry: false,
    onSuccess: (data, variables) => {
      // La respuesta ya es el estado final del semestre: no hace falta releerlo.
      queryClient.setQueryData(resultsKeys.bySemester(variables.semester), data);
      // La alerta de AG bajo la meta depende de la versión nueva (HU-062).
      void queryClient.invalidateQueries({
        queryKey: resultsKeys.belowTarget(variables.semester),
      });
      // El último punto del histórico de cada AG cambia con la versión nueva (HU-063).
      void queryClient.invalidateQueries({ queryKey: resultsKeys.historyAll });
    },
    onError: (error, variables) => {
      if (error.status === 409 || error.status === 404) {
        void queryClient.invalidateQueries({
          queryKey: resultsKeys.bySemester(variables.semester),
        });
        void queryClient.invalidateQueries({
          queryKey: resultsKeys.belowTarget(variables.semester),
        });
      }
    },
  });
}
