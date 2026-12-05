import { describe, expect, it } from 'vitest';
import {
  invitationDtoSchema,
  invitationIdParamSchema,
  invitationStatusSchema,
  listSurveyInvitationsQuerySchema,
  resendInvitationsRequestSchema,
  revokeInvitationRequestSchema,
  sendInvitationsRequestSchema,
} from './invitations.js';

describe('invitation shared contracts (HU-036, T-036-10)', () => {
  it('rejects unknown fields', () => {
    expect(sendInvitationsRequestSchema.safeParse({ extra: true }).success).toBe(false);
    expect(resendInvitationsRequestSchema.safeParse({ extra: 1 }).success).toBe(false);
    expect(invitationIdParamSchema.safeParse({ id: 'inv-1', extra: 'x' }).success).toBe(false);
    expect(listSurveyInvitationsQuerySchema.safeParse({ page: 1, extra: 'x' }).success).toBe(false);
  });

  it('rejects extra fields in the revoke body', () => {
    expect(revokeInvitationRequestSchema.safeParse({}).success).toBe(true);
    expect(revokeInvitationRequestSchema.safeParse({ reason: 'extra' }).success).toBe(false);
  });

  it('bounds page and pageSize', () => {
    expect(listSurveyInvitationsQuerySchema.safeParse({}).data).toEqual({
      page: 1,
      pageSize: 20,
    });
    expect(listSurveyInvitationsQuerySchema.safeParse({ page: 0 }).success).toBe(false);
    expect(listSurveyInvitationsQuerySchema.safeParse({ pageSize: 0 }).success).toBe(false);
    expect(listSurveyInvitationsQuerySchema.safeParse({ pageSize: 101 }).success).toBe(false);
    expect(listSurveyInvitationsQuerySchema.safeParse({ page: 2, pageSize: 100 }).success).toBe(
      true,
    );
  });

  it('accepts incomplete but valid invitations (null sentAt)', () => {
    const parsed = invitationDtoSchema.safeParse({
      id: 'inv-1',
      surveyId: 'srv-1',
      listMemberId: 'mem-1',
      fullName: 'Ana Torres',
      status: 'PENDING',
      expiresAt: '2026-12-08T10:00:00.000Z',
      sentAt: null,
      sendCount: 0,
      answeredAt: null,
      revokedAt: null,
    });

    expect(parsed.success).toBe(true);
  });

  it('rejects an unknown status', () => {
    expect(invitationStatusSchema.safeParse('UNKNOWN').success).toBe(false);
    expect(listSurveyInvitationsQuerySchema.safeParse({ status: 'UNKNOWN' }).success).toBe(false);
  });
});
