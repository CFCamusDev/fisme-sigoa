import { z } from 'zod';

export const INVITATION_STATUSES = ['PENDING', 'SENT', 'ANSWERED', 'EXPIRED', 'REVOKED'] as const;
export type InvitationStatusValue = (typeof INVITATION_STATUSES)[number];

export const INVITATION_ID_MAX_LENGTH = 64;
export const INVITATION_PAGE_MAX_SIZE = 100;

export const invitationStatusSchema = z.enum(INVITATION_STATUSES, {
  error: 'El estado de la invitación no es válido.',
});

export const invitationIdParamSchema = z
  .object({
    id: z
      .string({ error: 'El identificador de la invitación debe ser texto.' })
      .trim()
      .min(1, 'El identificador de la invitación es obligatorio.')
      .max(INVITATION_ID_MAX_LENGTH, 'El identificador de la invitación es demasiado largo.'),
  })
  .strict();

export const sendInvitationsRequestSchema = z.object({}).strict();

export const resendInvitationsRequestSchema = z.object({}).strict();

export const revokeInvitationRequestSchema = z.object({}).strict();

export const invitationDtoSchema = z.object({
  id: z.string().min(1),
  surveyId: z.string().min(1),
  listMemberId: z.string().min(1),
  fullName: z.string().min(1),
  status: invitationStatusSchema,
  expiresAt: z.string().datetime(),
  sentAt: z.string().datetime().nullable(),
  sendCount: z.number().int().min(0),
  answeredAt: z.string().datetime().nullable(),
  revokedAt: z.string().datetime().nullable(),
});

export const invitationsBatchResultSchema = z.object({
  created: z.number().int().min(0),
  skippedExisting: z.number().int().min(0),
  withoutEmail: z.number().int().min(0),
  failed: z.number().int().min(0),
  rotated: z.number().int().min(0),
  skipped: z.number().int().min(0),
});

export const listSurveyInvitationsQuerySchema = z
  .object({
    page: z.coerce
      .number({ error: 'La página debe ser un número.' })
      .int('La página debe ser un entero.')
      .min(1, 'La página debe ser mayor o igual a 1.')
      .default(1),
    pageSize: z.coerce
      .number({ error: 'El tamaño de página debe ser un número.' })
      .int('El tamaño de página debe ser un entero.')
      .min(1, 'El tamaño de página debe ser mayor o igual a 1.')
      .max(
        INVITATION_PAGE_MAX_SIZE,
        `El tamaño de página no puede superar ${INVITATION_PAGE_MAX_SIZE}.`,
      )
      .default(20),
    status: invitationStatusSchema.optional(),
  })
  .strict();

export const listSurveyInvitationsResponseSchema = z.object({
  items: z.array(invitationDtoSchema),
  total: z.number().int().min(0),
  page: z.number().int().min(1),
  pageSize: z.number().int().min(1).max(INVITATION_PAGE_MAX_SIZE),
});

export type InvitationIdParam = z.infer<typeof invitationIdParamSchema>;
export type SendInvitationsRequest = z.infer<typeof sendInvitationsRequestSchema>;
export type ResendInvitationsRequest = z.infer<typeof resendInvitationsRequestSchema>;
export type RevokeInvitationRequest = z.infer<typeof revokeInvitationRequestSchema>;
export type InvitationDto = z.infer<typeof invitationDtoSchema>;
export type InvitationsBatchResult = z.infer<typeof invitationsBatchResultSchema>;
export type ListSurveyInvitationsQuery = z.infer<typeof listSurveyInvitationsQuerySchema>;
export type ListSurveyInvitationsResponse = z.infer<typeof listSurveyInvitationsResponseSchema>;
