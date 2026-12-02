import { describe, expect, it, vi } from 'vitest';
import { mock } from 'vitest-mock-extended';
import type { AuditLogger } from '../../../shared/audit/audit-logger.js';
import { ForbiddenError } from '../../../shared/errors/app-error.js';
import type { UnitOfWork } from '../../../shared/unit-of-work/unit-of-work.js';
import type { Invitation } from '../domain/entities/invitation.js';
import type { Survey } from '../domain/entities/survey.js';
import { SurveyNotPublishedError } from '../domain/errors/survey-not-published-error.js';
import type { InvitationMailer } from '../domain/ports/invitation-mailer.js';
import type { InvitationRecipientReader } from '../domain/ports/invitation-recipient-reader.js';
import type { InvitationRepository } from '../domain/ports/invitation-repository.js';
import type { InvitationTokenGenerator } from '../domain/ports/invitation-token-generator.js';
import type { InvitationTtlProvider } from '../domain/ports/invitation-ttl-provider.js';
import type { SurveyPermissionChecker } from '../domain/ports/survey-permission-checker.js';
import type { SurveyRepository } from '../domain/ports/survey-repository.js';
import { SendInvitationsUseCase } from './send-invitations.js';

describe('SendInvitationsUseCase (HU-036, T-036-20)', () => {
  const now = new Date('2026-12-01T10:00:00.000Z');

  function makePublishedSurvey(status: Survey['status'] = 'PUBLISHED'): Survey {
    return {
      id: 'srv-1',
      sessionId: 'sess-1',
      title: 'Encuesta Empleadores 2026',
      status,
      minParticipation: 50,
      publishedAt: now,
      publishedBy: 'user-1',
      closedAt: null,
      closedBy: null,
      closeReason: null,
      createdBy: 'user-1',
      updatedBy: null,
      createdAt: now,
      updatedAt: now,
    };
  }

  function buildSut() {
    const surveyRepository = mock<SurveyRepository>();
    const invitationRepository = mock<InvitationRepository>();
    const recipientReader = mock<InvitationRecipientReader>();
    const tokenGenerator = mock<InvitationTokenGenerator>();
    const ttlProvider = mock<InvitationTtlProvider>();
    const invitationMailer = mock<InvitationMailer>();
    const permissionChecker = mock<SurveyPermissionChecker>();
    const auditLogger = mock<AuditLogger>();
    const unitOfWork: UnitOfWork = {
      run: async <T>(work: () => Promise<T>): Promise<T> => await work(),
    };

    permissionChecker.assertAllowed.mockResolvedValue(undefined);
    ttlProvider.resolveAt.mockResolvedValue(7);
    auditLogger.log.mockResolvedValue(undefined);
    invitationRepository.markSent.mockResolvedValue(true);

    let seq = 0;
    tokenGenerator.generate.mockImplementation((baseDate, days) => {
      seq += 1;
      return {
        token: `raw-token-${seq}`,
        tokenHash: `hash-${seq}`,
        expiresAt: new Date(baseDate.getTime() + days * 24 * 60 * 60 * 1000),
      };
    });

    const useCase = new SendInvitationsUseCase({
      surveyRepository,
      invitationRepository,
      recipientReader,
      tokenGenerator,
      ttlProvider,
      invitationMailer,
      permissionChecker,
      unitOfWork,
      auditLogger,
      clock: () => now,
    });

    return {
      useCase,
      surveyRepository,
      invitationRepository,
      recipientReader,
      tokenGenerator,
      ttlProvider,
      invitationMailer,
      permissionChecker,
      auditLogger,
    };
  }

  it('creates one invitation per member with email and expiry from TOKEN_DIAS', async () => {
    const sut = buildSut();
    sut.surveyRepository.findByIdForUpdate.mockResolvedValue(makePublishedSurvey());
    sut.ttlProvider.resolveAt.mockResolvedValue(10);
    sut.recipientReader.listBySessionId.mockResolvedValue([
      { listMemberId: 'mem-1', fullName: 'Ana Torres', email: 'ana@example.com' },
      { listMemberId: 'mem-2', fullName: 'Luis Vega', email: 'luis@example.com' },
    ]);
    sut.invitationRepository.createMany.mockImplementation(async (items) =>
      items.map((item, idx): Invitation => ({
        id: `inv-${idx + 1}`,
        surveyId: item.surveyId,
        listMemberId: item.listMemberId,
        tokenHash: item.tokenHash,
        status: 'PENDING',
        expiresAt: item.expiresAt,
        sentAt: null,
        sendCount: 0,
        answeredAt: null,
        revokedAt: null,
        revokedBy: null,
        createdBy: item.createdBy,
        createdAt: now,
        updatedAt: now,
      })),
    );
    sut.invitationMailer.sendBatch.mockResolvedValue([
      { tokenHash: 'hash-1', sent: true },
      { tokenHash: 'hash-2', sent: true },
    ]);

    const result = await sut.useCase.execute({ surveyId: 'srv-1', actorId: 'user-1' });

    expect(result).toEqual({
      created: 2,
      skippedExisting: 0,
      withoutEmail: 0,
      failed: 0,
      rotated: 0,
      skipped: 0,
    });
    expect(sut.ttlProvider.resolveAt).toHaveBeenCalledWith('2026-12-01');
    expect(sut.invitationMailer.sendBatch).toHaveBeenCalledTimes(1);
    const mailed = sut.invitationMailer.sendBatch.mock.calls[0]![0];
    expect(mailed).toHaveLength(2);
    expect(mailed[0]?.expiresAt.toISOString()).toBe('2026-12-11T10:00:00.000Z');
    expect(sut.invitationRepository.markSent).toHaveBeenCalledTimes(2);
    expect(sut.auditLogger.log).toHaveBeenCalledWith(
      expect.objectContaining({
        actor: 'user-1',
        action: 'CREATE',
        entity: 'Invitation',
        entityId: 'srv-1',
      }),
    );
  });

  it('skips members without email and reports them', async () => {
    const sut = buildSut();
    sut.surveyRepository.findByIdForUpdate.mockResolvedValue(makePublishedSurvey());
    sut.recipientReader.listBySessionId.mockResolvedValue([
      { listMemberId: 'mem-1', fullName: 'Ana Torres', email: 'ana@example.com' },
      { listMemberId: 'mem-2', fullName: 'Sin Correo', email: null },
      { listMemberId: 'mem-3', fullName: 'Blanco', email: '   ' },
    ]);
    sut.invitationRepository.createMany.mockImplementation(async (items) =>
      items.map((item) => ({
        id: 'inv-1',
        surveyId: item.surveyId,
        listMemberId: item.listMemberId,
        tokenHash: item.tokenHash,
        status: 'PENDING',
        expiresAt: item.expiresAt,
        sentAt: null,
        sendCount: 0,
        answeredAt: null,
        revokedAt: null,
        revokedBy: null,
        createdBy: item.createdBy,
        createdAt: now,
        updatedAt: now,
      })),
    );
    sut.invitationMailer.sendBatch.mockResolvedValue([{ tokenHash: 'hash-1', sent: true }]);

    const result = await sut.useCase.execute({ surveyId: 'srv-1', actorId: 'user-1' });

    expect(result.created).toBe(1);
    expect(result.withoutEmail).toBe(2);
    expect(sut.invitationRepository.createMany).toHaveBeenCalledWith(
      expect.arrayContaining([expect.objectContaining({ listMemberId: 'mem-1' })]),
    );
  });

  it('rejects a survey that is not published', async () => {
    const sut = buildSut();
    sut.surveyRepository.findByIdForUpdate.mockResolvedValue(makePublishedSurvey('DRAFT'));

    await expect(sut.useCase.execute({ surveyId: 'srv-1', actorId: 'user-1' })).rejects.toThrow(
      SurveyNotPublishedError,
    );
    expect(sut.invitationRepository.createMany).not.toHaveBeenCalled();
  });

  it('second send reports every member as already invited', async () => {
    const sut = buildSut();
    sut.surveyRepository.findByIdForUpdate.mockResolvedValue(makePublishedSurvey());
    sut.recipientReader.listBySessionId.mockResolvedValue([
      { listMemberId: 'mem-1', fullName: 'Ana Torres', email: 'ana@example.com' },
    ]);
    sut.invitationRepository.createMany.mockResolvedValue([]);

    const result = await sut.useCase.execute({ surveyId: 'srv-1', actorId: 'user-1' });

    expect(result.created).toBe(0);
    expect(result.skippedExisting).toBe(1);
    expect(sut.invitationMailer.sendBatch).not.toHaveBeenCalled();
  });

  it('a failed mail delivery leaves the invitation pending', async () => {
    const sut = buildSut();
    sut.surveyRepository.findByIdForUpdate.mockResolvedValue(makePublishedSurvey());
    sut.recipientReader.listBySessionId.mockResolvedValue([
      { listMemberId: 'mem-1', fullName: 'Ana Torres', email: 'ana@example.com' },
    ]);
    sut.invitationRepository.createMany.mockImplementation(async (items) =>
      items.map((item) => ({
        id: 'inv-1',
        surveyId: item.surveyId,
        listMemberId: item.listMemberId,
        tokenHash: item.tokenHash,
        status: 'PENDING',
        expiresAt: item.expiresAt,
        sentAt: null,
        sendCount: 0,
        answeredAt: null,
        revokedAt: null,
        revokedBy: null,
        createdBy: item.createdBy,
        createdAt: now,
        updatedAt: now,
      })),
    );
    sut.invitationMailer.sendBatch.mockResolvedValue([{ tokenHash: 'hash-1', sent: false }]);

    const result = await sut.useCase.execute({ surveyId: 'srv-1', actorId: 'user-1' });

    expect(result.created).toBe(1);
    expect(result.failed).toBe(1);
    expect(sut.invitationRepository.markSent).not.toHaveBeenCalled();
  });

  it('denies without invitacion.enviar', async () => {
    const sut = buildSut();
    sut.permissionChecker.assertAllowed.mockImplementation(async () => {
      throw new ForbiddenError('Permiso denegado.');
    });

    await expect(sut.useCase.execute({ surveyId: 'srv-1', actorId: 'user-1' })).rejects.toThrow(
      ForbiddenError,
    );
    expect(sut.surveyRepository.findByIdForUpdate).not.toHaveBeenCalled();
    expect(vi.isMockFunction(sut.permissionChecker.assertAllowed)).toBe(true);
  });
});
