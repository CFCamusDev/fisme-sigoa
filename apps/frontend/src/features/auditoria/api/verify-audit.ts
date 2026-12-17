import { auditVerificationSchema, type AuditVerificationDto } from '@sigoa/shared';
import { apiClient } from '@/lib/axios';

export async function verifyAudit(): Promise<AuditVerificationDto> {
  const response = await apiClient.post<unknown>('/auditoria/verificar');
  return auditVerificationSchema.parse(response.data);
}
