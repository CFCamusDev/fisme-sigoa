import {
  evaluateActionImpactResponseSchema,
  registerActionReportResponseSchema,
  type EvaluateActionImpactRequestDto,
  type EvaluateActionImpactResponseDto,
  type RegisterActionReportRequestDto,
  type RegisterActionReportResponseDto,
} from '@sigoa/shared';
import { apiClient } from '@/lib/axios';

/** Registra el informe con evidencia: la acción pasa a Implementada (HU-067, CA1). */
export async function registerActionReport(
  actionId: string,
  request: RegisterActionReportRequestDto,
): Promise<RegisterActionReportResponseDto> {
  const response = await apiClient.post<unknown>(
    `/improvement-actions/${actionId}/report`,
    request,
  );
  return registerActionReportResponseSchema.parse(response.data);
}

/** Registra la evaluación del impacto (Comité): la acción pasa a Evaluada (HU-067, CA2). */
export async function evaluateActionImpact(
  actionId: string,
  request: EvaluateActionImpactRequestDto,
): Promise<EvaluateActionImpactResponseDto> {
  const response = await apiClient.post<unknown>(
    `/improvement-actions/${actionId}/impact-evaluation`,
    request,
  );
  return evaluateActionImpactResponseSchema.parse(response.data);
}
