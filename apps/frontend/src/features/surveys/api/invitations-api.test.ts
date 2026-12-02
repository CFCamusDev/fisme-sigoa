import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { server } from '@/test/msw/server';
import { getSurveyInvitations } from './get-invitations';
import { resendInvitations } from './resend-invitations';
import { revokeInvitation } from './revoke-invitation';
import { sendInvitations } from './send-invitations';

describe('invitations API client (HU-036, T-036-16)', () => {
  const sampleBatch = {
    created: 2,
    skippedExisting: 0,
    withoutEmail: 1,
    failed: 0,
    rotated: 0,
    skipped: 0,
  };

  const sampleInvitation = {
    id: 'inv-1',
    surveyId: 'srv-1',
    listMemberId: 'mem-1',
    fullName: 'Ana Torres',
    status: 'SENT' as const,
    expiresAt: '2026-12-08T10:00:00.000Z',
    sentAt: '2026-12-01T10:00:00.000Z',
    sendCount: 1,
    answeredAt: null,
    revokedAt: null,
  };

  it('parses responses and encodes ids', async () => {
    let seenListUrl = '';
    let seenSendUrl = '';
    let seenResendUrl = '';
    let seenRevokeUrl = '';

    server.use(
      http.get('*/surveys/*/invitations', ({ request }) => {
        seenListUrl = request.url;
        return HttpResponse.json(
          { items: [sampleInvitation], total: 1, page: 1, pageSize: 20 },
          { status: 200 },
        );
      }),
      http.post('*/surveys/*/invitations', ({ request }) => {
        seenSendUrl = request.url;
        return HttpResponse.json(sampleBatch, { status: 200 });
      }),
      http.post('*/surveys/*/invitations/resend', ({ request }) => {
        seenResendUrl = request.url;
        return HttpResponse.json({ ...sampleBatch, created: 0, rotated: 2 }, { status: 200 });
      }),
      http.post('*/invitations/*/revoke', ({ request }) => {
        seenRevokeUrl = request.url;
        return HttpResponse.json(
          { ...sampleInvitation, status: 'REVOKED', revokedAt: '2026-12-02T10:00:00.000Z' },
          { status: 200 },
        );
      }),
    );

    const listed = await getSurveyInvitations('srv/1', { page: 2, pageSize: 10, status: 'SENT' });
    expect(listed.items).toHaveLength(1);
    expect(seenListUrl).toContain('/surveys/srv%2F1/invitations');
    expect(seenListUrl).toContain('page=2');
    expect(seenListUrl).toContain('status=SENT');

    const sent = await sendInvitations('srv/1');
    expect(sent.created).toBe(2);
    expect(seenSendUrl).toContain('/surveys/srv%2F1/invitations');

    const resent = await resendInvitations('srv/1');
    expect(resent.rotated).toBe(2);
    expect(seenResendUrl).toContain('/surveys/srv%2F1/invitations/resend');

    const revoked = await revokeInvitation('inv/1');
    expect(revoked.status).toBe('REVOKED');
    expect(seenRevokeUrl).toContain('/invitations/inv%2F1/revoke');
  });
});
