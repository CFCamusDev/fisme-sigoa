import { InvalidNotEvaluatedReasonError } from '../errors/measurement-errors.js';
import {
  isNotEvaluatedReason,
  NOT_EVALUATED_DETAIL_MAX_LENGTH,
  type NotEvaluatedReason,
} from '../value-objects/not-evaluated-reason.js';

export interface NormalizeNotEvaluatedInput {
  readonly reason: unknown;
  readonly detail?: string | null;
}

export interface NormalizedNotEvaluated {
  readonly reason: NotEvaluatedReason;
  readonly detail: string | null;
}

/**
 * Valida y normaliza el motivo y detalle de un registro «No evaluado» (RN-077, RS-053).
 */
export function normalizeNotEvaluated(input: NormalizeNotEvaluatedInput): NormalizedNotEvaluated {
  if (!isNotEvaluatedReason(input.reason)) {
    throw new InvalidNotEvaluatedReasonError(
      'Debes seleccionar un motivo válido para marcar como «No evaluado».',
    );
  }

  const trimmedDetail = typeof input.detail === 'string' ? input.detail.trim() : '';

  if (input.reason === 'OTHER') {
    if (trimmedDetail.length === 0) {
      throw new InvalidNotEvaluatedReasonError(
        'Debes ingresar un detalle cuando el motivo es «Otro».',
      );
    }
    if (trimmedDetail.length > NOT_EVALUATED_DETAIL_MAX_LENGTH) {
      throw new InvalidNotEvaluatedReasonError(
        `El detalle del motivo no puede superar los ${NOT_EVALUATED_DETAIL_MAX_LENGTH} caracteres.`,
      );
    }
    return {
      reason: input.reason,
      detail: trimmedDetail,
    };
  }

  if (trimmedDetail.length > 0) {
    throw new InvalidNotEvaluatedReasonError(
      'Solo se permite ingresar un detalle cuando el motivo es «Otro».',
    );
  }

  return {
    reason: input.reason,
    detail: null,
  };
}
