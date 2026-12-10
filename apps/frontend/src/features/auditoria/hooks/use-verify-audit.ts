import { useMutation, type UseMutationResult } from '@tanstack/react-query';
import type { AuditVerificationDto } from '@sigoa/shared';
import type { ApiError } from '@/lib/api-error';
import { verifyAudit } from '../api/verify-audit';

/**
 * Verificación de la cadena bajo demanda (HU-071, RS-042). Único punto de entrada de la
 * operación en el cliente; mientras `isPending` la interfaz deshabilita el botón (D5 del plan).
 */
export function useVerifyAudit(): UseMutationResult<AuditVerificationDto, ApiError, void> {
  return useMutation<AuditVerificationDto, ApiError, void>({
    mutationFn: () => verifyAudit(),
    retry: false,
  });
}
