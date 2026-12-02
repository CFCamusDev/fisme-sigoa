import { describe, expect, it } from 'vitest';
import {
  CONVOCATION_MESSAGE_MAX_LENGTH,
  convokeSessionRequestSchema,
  retryConvocationRequestSchema,
  sessionConvocationDtoSchema,
} from './session-convocations.js';

describe('convokeSessionRequestSchema', () => {
  it('defaults to a convocation without message', () => {
    expect(convokeSessionRequestSchema.parse({})).toEqual({ kind: 'CONVOCATION' });
  });

  it('accepts an update with a trimmed message', () => {
    expect(convokeSessionRequestSchema.parse({ kind: 'UPDATE', message: '  Sala 2  ' })).toEqual({
      kind: 'UPDATE',
      message: 'Sala 2',
    });
  });

  it('turns an empty or blank message into null', () => {
    expect(convokeSessionRequestSchema.parse({ message: '   ' }).message).toBeNull();
    expect(convokeSessionRequestSchema.parse({ message: '' }).message).toBeNull();
  });

  it('accepts exactly 500 characters and rejects 501', () => {
    const ok = 'a'.repeat(CONVOCATION_MESSAGE_MAX_LENGTH);
    expect(convokeSessionRequestSchema.safeParse({ message: ok }).success).toBe(true);
    expect(convokeSessionRequestSchema.safeParse({ message: `${ok}a` }).success).toBe(false);
  });

  it('rejects unknown kinds and unknown fields', () => {
    expect(convokeSessionRequestSchema.safeParse({ kind: 'RESEND' }).success).toBe(false);
    expect(convokeSessionRequestSchema.safeParse({ recordingUrl: 'https://x.test' }).success).toBe(
      false,
    );
  });
});

describe('retryConvocationRequestSchema', () => {
  it('accepts an empty body and rejects unknown fields', () => {
    expect(retryConvocationRequestSchema.safeParse({}).success).toBe(true);
    expect(retryConvocationRequestSchema.safeParse({ all: true }).success).toBe(false);
  });
});

describe('sessionConvocationDtoSchema', () => {
  const dto = {
    id: 'c-1',
    sessionId: 's-1',
    kind: 'CONVOCATION',
    message: null,
    snapshot: {
      sessionDate: '2026-12-10',
      startTime: '10:00',
      modality: 'IN_PERSON',
      meetingUrl: null,
    },
    summary: { sent: 1, failed: 1, pending: 0, withoutEmail: 2 },
    createdBy: 'u-1',
    createdAt: '2026-12-02T15:00:00.000Z',
    recipients: [
      {
        id: 'r-1',
        listMemberId: 'm-1',
        fullName: 'Ana Prueba',
        status: 'SENT',
        failureReason: null,
        sentAt: '2026-12-02T15:00:01.000Z',
      },
      {
        id: 'r-2',
        listMemberId: 'm-2',
        fullName: 'Beto Prueba',
        status: 'FAILED',
        failureReason: 'DELIVERY_FAILED',
        sentAt: null,
      },
    ],
  };

  it('accepts nulls where the database is nullable', () => {
    expect(sessionConvocationDtoSchema.safeParse(dto).success).toBe(true);
  });

  it('rejects an email address or a recording url in the payload', () => {
    expect(
      sessionConvocationDtoSchema.safeParse({
        ...dto,
        recipients: [{ ...dto.recipients[0], email: 'ana@example.test' }],
      }).success,
    ).toBe(false);
    expect(
      sessionConvocationDtoSchema.safeParse({
        ...dto,
        snapshot: { ...dto.snapshot, recordingUrl: 'https://rec.example.com' },
      }).success,
    ).toBe(false);
  });

  it('rejects a free-text failure reason', () => {
    expect(
      sessionConvocationDtoSchema.safeParse({
        ...dto,
        recipients: [{ ...dto.recipients[1], failureReason: 'mailbox ana@example.test full' }],
      }).success,
    ).toBe(false);
  });
});
