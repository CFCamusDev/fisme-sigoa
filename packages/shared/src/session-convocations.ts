import { z } from 'zod';
import { sessionDateSchema, sessionModalitySchema, sessionStartTimeSchema } from './sessions.js';

export const CONVOCATION_KINDS = ['CONVOCATION', 'UPDATE'] as const;
export type ConvocationKindValue = (typeof CONVOCATION_KINDS)[number];

export const CONVOCATION_RECIPIENT_STATUSES = ['PENDING', 'SENT', 'FAILED'] as const;
export type ConvocationRecipientStatusValue = (typeof CONVOCATION_RECIPIENT_STATUSES)[number];

/** Códigos del motivo de fallo; la interfaz los traduce al español (nunca el texto del proveedor). */
export const CONVOCATION_FAILURE_REASONS = ['DELIVERY_FAILED'] as const;
export type ConvocationFailureReasonValue = (typeof CONVOCATION_FAILURE_REASONS)[number];

export const CONVOCATION_MESSAGE_MAX_LENGTH = 500;

export const convocationKindSchema = z.enum(CONVOCATION_KINDS, {
  message: 'El tipo debe ser CONVOCATION o UPDATE',
});

export const convocationRecipientStatusSchema = z.enum(CONVOCATION_RECIPIENT_STATUSES);

export const convocationFailureReasonSchema = z.enum(CONVOCATION_FAILURE_REASONS);

const optionalMessageSchema = z.preprocess(
  (value) => (typeof value === 'string' && value.trim() === '' ? null : value),
  z
    .string()
    .trim()
    .max(
      CONVOCATION_MESSAGE_MAX_LENGTH,
      `El mensaje no puede superar los ${CONVOCATION_MESSAGE_MAX_LENGTH} caracteres`,
    )
    .nullable()
    .optional(),
);

export const convokeSessionRequestSchema = z
  .object({
    kind: convocationKindSchema.default('CONVOCATION'),
    message: optionalMessageSchema,
  })
  .strict();

export type ConvokeSessionRequest = z.infer<typeof convokeSessionRequestSchema>;

export const retryConvocationRequestSchema = z.object({}).strict();

export type RetryConvocationRequest = z.infer<typeof retryConvocationRequestSchema>;

export const convocationSnapshotSchema = z
  .object({
    sessionDate: sessionDateSchema,
    startTime: sessionStartTimeSchema,
    modality: sessionModalitySchema,
    meetingUrl: z.string().nullable(),
  })
  .strict();

export type ConvocationSnapshot = z.infer<typeof convocationSnapshotSchema>;

export const convocationRecipientDtoSchema = z
  .object({
    id: z.string(),
    listMemberId: z.string(),
    fullName: z.string(),
    status: convocationRecipientStatusSchema,
    failureReason: convocationFailureReasonSchema.nullable(),
    sentAt: z.string().nullable(),
  })
  .strict();

export type ConvocationRecipientDto = z.infer<typeof convocationRecipientDtoSchema>;

export const convocationSummarySchema = z
  .object({
    sent: z.number().int().min(0),
    failed: z.number().int().min(0),
    pending: z.number().int().min(0),
    withoutEmail: z.number().int().min(0),
  })
  .strict();

export type ConvocationSummary = z.infer<typeof convocationSummarySchema>;

export const sessionConvocationDtoSchema = z
  .object({
    id: z.string(),
    sessionId: z.string(),
    kind: convocationKindSchema,
    message: z.string().nullable(),
    snapshot: convocationSnapshotSchema,
    summary: convocationSummarySchema,
    createdBy: z.string(),
    createdAt: z.string(),
    recipients: z.array(convocationRecipientDtoSchema),
  })
  .strict();

export type SessionConvocationDto = z.infer<typeof sessionConvocationDtoSchema>;

export const CONVOCATION_BLOCK_REASONS = [
  'NO_LIST',
  'NO_RECIPIENTS_WITH_EMAIL',
  'IN_THE_PAST',
  'ALREADY_CONVOKED',
  'NOT_CONVOKED',
  'UNCHANGED',
  'IN_PROGRESS',
] as const;
export type ConvocationBlockReasonValue = (typeof CONVOCATION_BLOCK_REASONS)[number];

export const CONVOCATION_CHANGED_FIELDS = [
  'sessionDate',
  'startTime',
  'modality',
  'meetingUrl',
] as const;
export type ConvocationChangedFieldValue = (typeof CONVOCATION_CHANGED_FIELDS)[number];

export const CONVOCATION_HISTORY_MAX = 20;

export const convocationBlockReasonSchema = z.enum(CONVOCATION_BLOCK_REASONS);

export const sessionConvocationDetailSchema = sessionConvocationDtoSchema.extend({
  createdByName: z.string().nullable(),
});

export type SessionConvocationDetail = z.infer<typeof sessionConvocationDetailSchema>;

export const convocationHistoryItemSchema = z
  .object({
    id: z.string(),
    kind: convocationKindSchema,
    createdAt: z.string(),
    createdBy: z.string(),
    createdByName: z.string().nullable(),
    summary: convocationSummarySchema,
  })
  .strict();

export type ConvocationHistoryItem = z.infer<typeof convocationHistoryItemSchema>;

export const sessionConvocationOverviewSchema = z
  .object({
    sessionId: z.string(),
    status: z.enum(['NOT_CONVOKED', 'CONVOKED']),
    preview: convocationSnapshotSchema,
    eligibility: z
      .object({
        withEmailCount: z.number().int().min(0),
        withoutEmail: z.array(
          z.object({ listMemberId: z.string(), fullName: z.string() }).strict(),
        ),
      })
      .strict(),
    canConvoke: z.boolean(),
    convokeBlockReason: convocationBlockReasonSchema.nullable(),
    change: z
      .object({ changed: z.boolean(), fields: z.array(z.enum(CONVOCATION_CHANGED_FIELDS)) })
      .strict(),
    canUpdate: z.boolean(),
    updateBlockReason: convocationBlockReasonSchema.nullable(),
    retryableCount: z.number().int().min(0),
    inProgress: z.boolean(),
    latest: sessionConvocationDetailSchema.nullable(),
    history: z.array(convocationHistoryItemSchema).max(CONVOCATION_HISTORY_MAX),
  })
  .strict();

export type SessionConvocationOverview = z.infer<typeof sessionConvocationOverviewSchema>;
