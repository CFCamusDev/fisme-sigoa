import { sessionConvocationDtoSchema, type SessionConvocationDto } from '@sigoa/shared';
import type {
  ConvocationRecipientRecord,
  ConvocationRecord,
} from '../domain/ports/session-convocation-repository.js';

export function buildConvocationDto(
  convocation: ConvocationRecord,
  recipients: readonly ConvocationRecipientRecord[],
): SessionConvocationDto {
  const count = (status: ConvocationRecipientRecord['status']): number =>
    recipients.filter((recipient) => recipient.status === status).length;

  return sessionConvocationDtoSchema.parse({
    id: convocation.id,
    sessionId: convocation.sessionId,
    kind: convocation.kind,
    message: convocation.message,
    snapshot: {
      sessionDate: convocation.snapshot.sessionDate,
      startTime: convocation.snapshot.startTime,
      modality: convocation.snapshot.modality,
      meetingUrl: convocation.snapshot.meetingUrl,
    },
    summary: {
      sent: count('SENT'),
      failed: count('FAILED'),
      pending: count('PENDING'),
      withoutEmail: convocation.withoutEmailCount,
    },
    createdBy: convocation.createdBy,
    createdAt: convocation.createdAt.toISOString(),
    recipients: recipients.map((recipient) => ({
      id: recipient.id,
      listMemberId: recipient.listMemberId,
      fullName: recipient.fullName,
      status: recipient.status,
      failureReason: recipient.failureReason,
      sentAt: recipient.sentAt ? recipient.sentAt.toISOString() : null,
    })),
  });
}
