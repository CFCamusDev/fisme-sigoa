import { z } from 'zod';
import { MINUTES_EVIDENCE_ALLOWED_MIME_TYPES } from './minutes-evidence.js';
import { surveyResultItemSchema } from './survey-results.js';

/** Estados del acta (LS 5.7). HU-042 solo crea `DRAFT`; el resto llega con HUs posteriores. */
export const MINUTES_STATUSES = ['DRAFT', 'IN_REVIEW', 'SIGNED', 'VOIDED'] as const;
export const minutesStatusSchema = z.enum(MINUTES_STATUSES, {
  message: 'El estado del acta no es válido',
});
export type MinutesStatusValue = z.infer<typeof minutesStatusSchema>;

/** Motivos que impiden enviar un acta a revisión (HU-092, RF-044, RS-034). */
export const MINUTES_SUBMIT_BLOCKERS = ['COMMITTEE_MISSING'] as const;
export const minutesSubmitBlockerSchema = z.enum(MINUTES_SUBMIT_BLOCKERS, {
  message: 'El motivo de bloqueo del envío no es válido',
});
export type MinutesSubmitBlockerValue = z.infer<typeof minutesSubmitBlockerSchema>;

export const MINUTES_CONTRIBUTION_KINDS = ['OE', 'AG', 'OPEN_QUESTION'] as const;
export const minutesContributionKindSchema = z.enum(MINUTES_CONTRIBUTION_KINDS, {
  message: 'El tipo de aporte no es válido',
});
export type MinutesContributionKindValue = z.infer<typeof minutesContributionKindSchema>;

const idSchema = z.string().min(1).max(64);
const isoDateTimeSchema = z.string().datetime();
const isoDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const countSchema = z.number().int().min(0);

/** `POST /sessions/:id/minutes`: sin cuerpo ni parámetros de consulta (RF-042). */
export const generateMinutesBodySchema = z.object({}).strict();
export type GenerateMinutesBody = z.infer<typeof generateMinutesBodySchema>;

/** `GET /sessions/:id/minutes`: la consulta no admite parámetros. */
export const minutesQuerySchema = z.object({}).strict();
export type MinutesQuery = z.infer<typeof minutesQuerySchema>;

export const minutesGeneralSchema = z
  .object({
    sessionDate: isoDateSchema,
    startTime: z.string().min(1).max(10),
    modality: z.enum(['VIRTUAL', 'IN_PERSON', 'HYBRID']),
    meetingUrl: z.string().nullable(),
    recordingUrl: z.string().nullable(),
    convenedBy: z.string(),
  })
  .strict();

export const minutesAgendaPointSchema = z
  .object({ number: z.number().int().min(1), item: z.string().min(1) })
  .strict();

export const minutesAttendeeSchema = z
  .object({ number: z.number().int().min(1), name: z.string().min(1), role: z.string().nullable() })
  .strict();

export const minutesEarlyCloseSchema = z
  .object({
    minRequired: countSchema,
    reason: z.string().nullable(),
  })
  .strict();
export type MinutesEarlyCloseDto = z.infer<typeof minutesEarlyCloseSchema>;

export const minutesSurveyResultsSchema = z
  .object({
    surveyId: idSchema,
    surveyTitle: z.string(),
    totalRespondents: countSchema,
    items: z.array(surveyResultItemSchema),
    earlyClose: minutesEarlyCloseSchema.optional(),
  })
  .strict();

/** Contenido prellenado del acta (secciones I a IV del Anexo 2), guardado como snapshot. */
export const minutesContentSchema = z
  .object({
    schemaVersion: z.literal(1),
    general: minutesGeneralSchema,
    agenda: z.array(minutesAgendaPointSchema),
    attendees: z.array(minutesAttendeeSchema),
    results: z.array(minutesSurveyResultsSchema),
  })
  .strict();
export type MinutesContentDto = z.infer<typeof minutesContentSchema>;

export const minutesContributionDtoSchema = z
  .object({
    id: idSchema,
    kind: minutesContributionKindSchema,
    code: z.string().nullable(),
    heading: z.string().min(1),
    text: z.string(),
    order: z.number().int().min(1),
  })
  .strict();
export type MinutesContributionDto = z.infer<typeof minutesContributionDtoSchema>;

export const minutesTemplateVersionSchema = z
  .object({
    id: idSchema,
    number: z.number().int().min(1),
    templateCode: z.string().min(1),
    templateName: z.string().min(1),
  })
  .strict();
export type MinutesTemplateVersionDto = z.infer<typeof minutesTemplateVersionSchema>;

/** OE o AG del catálogo vigente que se puede elegir para un aporte nuevo (solo con el acta en Borrador). */
export const minutesContributionTargetSchema = z
  .object({
    kind: z.enum(['OE', 'AG']),
    code: z.string().min(1).max(64),
    title: z.string().min(1),
  })
  .strict();
export type MinutesContributionTargetDto = z.infer<typeof minutesContributionTargetSchema>;

export const MINUTES_SIGNER_POSITIONS = ['PRESIDENT', 'MEMBER'] as const;
export const minutesSignerPositionSchema = z.enum(MINUTES_SIGNER_POSITIONS, {
  message: 'El cargo del firmante no es válido',
});
export type MinutesSignerPositionValue = z.infer<typeof minutesSignerPositionSchema>;

export const minutesReviewSignerSchema = z
  .object({
    fullName: z.string().min(1),
    degree: z.string().nullable(),
    position: minutesSignerPositionSchema,
  })
  .strict();
export type MinutesReviewSignerDto = z.infer<typeof minutesReviewSignerSchema>;

export const minutesReviewEvidenceSchema = z
  .object({
    evidenceId: idSchema,
    order: z.number().int().min(1),
    description: z.string(),
    fileName: z.string(),
    mimeType: z.enum(MINUTES_EVIDENCE_ALLOWED_MIME_TYPES),
    sizeBytes: z.number().int().nonnegative(),
  })
  .strict();
export type MinutesReviewEvidenceDto = z.infer<typeof minutesReviewEvidenceSchema>;

/** Snapshot público de firmantes y evidencias congelado al enviar el acta a revisión (sin ids internos ni sha256, D10). */
export const minutesReviewSnapshotSchema = z
  .object({
    frozenAt: isoDateTimeSchema,
    signers: z.array(minutesReviewSignerSchema),
    evidences: z.array(minutesReviewEvidenceSchema),
    omittedEvidenceCount: z.number().int().nonnegative(),
  })
  .strict();
export type MinutesReviewSnapshotDto = z.infer<typeof minutesReviewSnapshotSchema>;

/** Constantes del PDF firmado del acta (RF-045, RNF-013): solo PDF y hasta 10 MiB. */
export const MINUTES_SIGNED_PDF_MIME_TYPE = 'application/pdf';
export const MINUTES_SIGNED_PDF_MAX_BYTES = 10_485_760;

/** Firma del acta: quién, cuándo y el hash SHA-256 del PDF firmado (sin ubicación del archivo). */
export const minutesSignatureSchema = z
  .object({
    signedAt: isoDateTimeSchema,
    signedById: z.string().min(1),
    sha256: z.string().regex(/^[0-9a-f]{64}$/, 'El hash SHA-256 no es válido'),
    sizeBytes: z.number().int().positive(),
  })
  .strict();
export type MinutesSignatureDto = z.infer<typeof minutesSignatureSchema>;

export const minutesDtoSchema = z
  .object({
    id: idSchema,
    sessionId: idSchema,
    number: z.string().min(1),
    year: z.number().int().min(1900).max(2200),
    sequence: z.number().int().min(1),
    status: minutesStatusSchema,
    templateVersion: minutesTemplateVersionSchema,
    correctedMinutesId: idSchema.nullable(),
    /** Motivo de la corrección; solo lo tiene un acta que corrige a otra (RF-046). */
    correctionReason: z.string().nullable(),
    /** Corrección viva de esta acta (en curso o firmada), si existe (RF-046). */
    replacedByMinutesId: idSchema.nullable(),
    content: minutesContentSchema,
    reviewSnapshot: minutesReviewSnapshotSchema.nullable(),
    returnComment: z.string().nullable(),
    signature: minutesSignatureSchema.nullable(),
    contributions: z.array(minutesContributionDtoSchema),
    contributionTargets: z.array(minutesContributionTargetSchema),
    /** Motivos que bloquean «Enviar a revisión»; vacío si se puede enviar o no está en Borrador (HU-092). */
    submitBlockers: z.array(minutesSubmitBlockerSchema),
    createdById: z.string().min(1),
    createdAt: isoDateTimeSchema,
    /** Token de concurrencia de `PATCH /minutes/:id` (`expectedUpdatedAt`). */
    updatedAt: isoDateTimeSchema,
  })
  .strict();
export type MinutesDto = z.infer<typeof minutesDtoSchema>;

export const MAX_MINUTES_AGENDA_POINTS = 50;
export const MAX_MINUTES_AGENDA_ITEM_LENGTH = 500;
export const MAX_MINUTES_CONTRIBUTIONS = 200;
export const MAX_MINUTES_CONTRIBUTION_TEXT_LENGTH = 20_000;
export const MAX_MINUTES_RETURN_COMMENT_LENGTH = 1000;
export const MAX_MINUTES_CORRECTION_REASON_LENGTH = 1000;

/** `PATCH /minutes/:id`: parámetro de ruta (RF-043). */
export const minutesIdParamSchema = z.object({ id: idSchema }).strict();
export type MinutesIdParam = z.infer<typeof minutesIdParamSchema>;

/** `PATCH /minutes/:id`: sin parámetros de consulta. */
export const editMinutesQuerySchema = z.object({}).strict();
export type EditMinutesQuery = z.infer<typeof editMinutesQuerySchema>;

const contributionTextSchema = z
  .string({ message: 'El texto del aporte es obligatorio' })
  .max(
    MAX_MINUTES_CONTRIBUTION_TEXT_LENGTH,
    `El texto del aporte no puede superar los ${MAX_MINUTES_CONTRIBUTION_TEXT_LENGTH} caracteres`,
  );

/** Aporte existente: solo cambia su texto; su tipo, código y título no se editan. */
export const editExistingContributionSchema = z
  .object({ id: idSchema, text: contributionTextSchema })
  .strict();

/** Aporte nuevo sobre un OE o AG del catálogo vigente; el título lo arma el servidor. */
export const editNewContributionSchema = z
  .object({
    kind: z.enum(['OE', 'AG'], { message: 'El aporte nuevo debe ser de un OE o un AG' }),
    code: z.string().trim().min(1, 'El código es obligatorio').max(64),
    text: contributionTextSchema,
  })
  .strict();

/**
 * `PATCH /minutes/:id`: reemplaza la agenda y los aportes del acta en Borrador. No admite `results`,
 * `attendees` ni `general`: los resultados no se editan a mano (CA2). `expectedUpdatedAt` es el
 * `updatedAt` leído; si otra persona guardó antes, la respuesta es 409.
 */
export const editMinutesBodySchema = z
  .object({
    expectedUpdatedAt: isoDateTimeSchema,
    agenda: z
      .array(
        z
          .string({ message: 'Cada punto de la agenda es un texto' })
          .trim()
          .min(1, 'Cada punto de la agenda debe tener texto')
          .max(MAX_MINUTES_AGENDA_ITEM_LENGTH),
      )
      .max(MAX_MINUTES_AGENDA_POINTS, 'La agenda tiene demasiados puntos'),
    contributions: z
      .array(z.union([editExistingContributionSchema, editNewContributionSchema]))
      .max(MAX_MINUTES_CONTRIBUTIONS, 'El acta tiene demasiados aportes'),
  })
  .strict();
export type EditMinutesBody = z.infer<typeof editMinutesBodySchema>;

/** `POST /minutes/:id/review`: envía el acta en Borrador a revisión (RF-044). */
export const submitMinutesForReviewBodySchema = z
  .object({
    expectedUpdatedAt: isoDateTimeSchema,
  })
  .strict();
export type SubmitMinutesForReviewBody = z.infer<typeof submitMinutesForReviewBodySchema>;

/** `POST /minutes/:id/return`: devuelve el acta En revisión a Borrador con comentario obligatorio (RF-044). */
export const returnMinutesToDraftBodySchema = z
  .object({
    expectedUpdatedAt: isoDateTimeSchema,
    comment: z
      .string({ message: 'El comentario de devolución es obligatorio' })
      .trim()
      .min(1, 'El comentario de devolución es obligatorio')
      .max(
        MAX_MINUTES_RETURN_COMMENT_LENGTH,
        `El comentario de devolución no puede superar los ${MAX_MINUTES_RETURN_COMMENT_LENGTH} caracteres`,
      ),
  })
  .strict();
export type ReturnMinutesToDraftBody = z.infer<typeof returnMinutesToDraftBodySchema>;

/** `POST /minutes/:id/sign`: firma el acta En revisión; el PDF viaja como cuerpo binario (RF-045). */
export const signMinutesQuerySchema = z
  .object({
    expectedUpdatedAt: isoDateTimeSchema,
  })
  .strict();
export type SignMinutesQuery = z.infer<typeof signMinutesQuerySchema>;

/** `POST /minutes/:id/correct`: crea el acta de corrección de un acta Firmada (RF-046). */
export const correctMinutesQuerySchema = z.object({}).strict();
export type CorrectMinutesQuery = z.infer<typeof correctMinutesQuerySchema>;

export const correctMinutesBodySchema = z
  .object({
    reason: z
      .string({ message: 'El motivo de la corrección es obligatorio' })
      .trim()
      .min(1, 'El motivo de la corrección es obligatorio')
      .max(
        MAX_MINUTES_CORRECTION_REASON_LENGTH,
        `El motivo de la corrección no puede superar los ${MAX_MINUTES_CORRECTION_REASON_LENGTH} caracteres`,
      ),
  })
  .strict();
export type CorrectMinutesBody = z.infer<typeof correctMinutesBodySchema>;

/** `GET /minutes/:id/pdf`: parámetro de ruta para descargar el acta en PDF (RF-047). */
export const downloadMinutesPdfParamsSchema = z.object({ id: idSchema }).strict();
export type DownloadMinutesPdfParams = z.infer<typeof downloadMinutesPdfParamsSchema>;

/** `GET /minutes/:id/pdf`: la consulta no admite parámetros. */
export const downloadMinutesPdfQuerySchema = z.object({}).strict();
export type DownloadMinutesPdfQuery = z.infer<typeof downloadMinutesPdfQuerySchema>;
