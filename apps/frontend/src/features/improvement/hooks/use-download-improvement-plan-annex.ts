import { useMutation, type UseMutationResult } from '@tanstack/react-query';
import type { ApiError } from '@/lib/api-error';
import {
  downloadImprovementPlanAnnex,
  type DownloadImprovementPlanAnnexResult,
} from '../api/download-improvement-plan-annex';

/** Descarga del Anexo 4: sin reintentos para no generar el PDF dos veces (HU-068). */
export function useDownloadImprovementPlanAnnex(): UseMutationResult<
  DownloadImprovementPlanAnnexResult,
  ApiError,
  string
> {
  return useMutation<DownloadImprovementPlanAnnexResult, ApiError, string>({
    mutationFn: (planId) => downloadImprovementPlanAnnex(planId),
    retry: false,
  });
}
