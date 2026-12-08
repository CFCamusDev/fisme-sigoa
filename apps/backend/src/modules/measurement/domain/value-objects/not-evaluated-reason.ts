export const NOT_EVALUATED_REASONS = ['DID_NOT_SUBMIT', 'DISABLED', 'WITHDRAWN', 'OTHER'] as const;

export type NotEvaluatedReason = (typeof NOT_EVALUATED_REASONS)[number];

export const NOT_EVALUATED_DETAIL_MAX_LENGTH = 200;

export function isNotEvaluatedReason(value: unknown): value is NotEvaluatedReason {
  return typeof value === 'string' && (NOT_EVALUATED_REASONS as readonly string[]).includes(value);
}
