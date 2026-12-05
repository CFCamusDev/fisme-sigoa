export const CONVOCATION_KINDS = ['CONVOCATION', 'UPDATE'] as const;

export type ConvocationKind = (typeof CONVOCATION_KINDS)[number];

export const CONVOCATION_MESSAGE_MAX = 500;
