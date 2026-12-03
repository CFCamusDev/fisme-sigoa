import { describe, expect, it } from 'vitest';
import { mock } from 'vitest-mock-extended';
import type { AuditLogger } from '../../../shared/audit/audit-logger.js';
import { ForbiddenError } from '../../../shared/errors/app-error.js';
import type { UnitOfWork } from '../../../shared/unit-of-work/unit-of-work.js';
import { Session } from '../domain/entities/session.js';
import {
  InvalidSessionEvidenceError,
  SessionEvidenceLimitReachedError,
  SessionExecutionNotOpenError,
  SessionNotFoundError,
} from '../domain/errors/index.js';
import type {
  SessionEvidenceRepository,
  SessionPermissionChecker,
  SessionProcessExecutionReader,
  SessionRepository,
} from '../domain/ports/index.js';
import { AddSessionEvidenceLinkUseCase } from './add-session-evidence-link.js';

const NOW = new Date('2026-12-02T15:00:00.000Z');

function makeSession() {
  return Session.rehydrate({
    id: 'sess-1',
    stakeholderType: 'EMPLOYER',
    stakeholderListId: 'list-1',
    sessionDate: '2026-12-10',
    startTime: '10:00',
    modality: 'IN_PERSON',
    meetingUrl: null,
    recordingUrl: null,
    executionIds: ['exec-1'],
    createdBy: 'user-1',
    updatedBy: null,
    createdAt: NOW,
    updatedAt: NOW,
  });
}

function createHarness(options: { count?: number; maxPerSession?: number; status?: string } = {}) {
  const sessionRepository = mock<SessionRepository>();
  sessionRepository.findByIdForUpdate.mockResolvedValue(makeSession());
  const processExecutionReader = mock<SessionProcessExecutionReader>();
  processExecutionReader.findByIds.mockResolvedValue([
    { id: 'exec-1', name: 'Medición OE 2026', status: options.status ?? 'IN_PROGRESS' },
  ] as never);
  const evidenceRepository = mock<SessionEvidenceRepository>();
  evidenceRepository.countBySession.mockResolvedValue(options.count ?? 0);
  evidenceRepository.save.mockResolvedValue(undefined);
  const permissionChecker = mock<SessionPermissionChecker>();
  permissionChecker.assertAllowed.mockResolvedValue(undefined);
  const unitOfWork: UnitOfWork = {
    run: async <T>(work: () => Promise<T>): Promise<T> => await work(),
  };
  const auditLogger = mock<AuditLogger>();
  auditLogger.log.mockResolvedValue(undefined);

  const useCase = new AddSessionEvidenceLinkUseCase({
    sessionRepository,
    processExecutionReader,
    evidenceRepository,
    permissionChecker,
    unitOfWork,
    auditLogger,
    idGenerator: () => 'ev-1',
    clock: () => NOW,
    maxPerSession: options.maxPerSession,
  });
  return { useCase, sessionRepository, evidenceRepository, permissionChecker, auditLogger };
}

const COMMAND = {
  actorId: 'user-2',
  ip: '127.0.0.1',
  sessionId: 'sess-1',
  url: 'https://meet.example.test/grabacion',
  description: 'Grabación de la reunión',
};

describe('AddSessionEvidenceLinkUseCase (HU-041)', () => {
  it('saves a link evidence and audits it', async () => {
    const { useCase, evidenceRepository, auditLogger } = createHarness();

    const dto = await useCase.execute(COMMAND);

    expect(dto).toMatchObject({
      id: 'ev-1',
      kind: 'LINK',
      url: COMMAND.url,
      fileName: null,
      mimeType: null,
      sizeBytes: null,
      sha256: null,
    });
    expect(evidenceRepository.save).toHaveBeenCalledTimes(1);
    expect(auditLogger.log).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'CREATE', entity: 'Evidence', actor: 'user-2' }),
    );
  });

  it('requires the edit permission', async () => {
    const { useCase, permissionChecker, evidenceRepository } = createHarness();
    permissionChecker.assertAllowed.mockRejectedValue(new ForbiddenError('sin permiso'));

    await expect(useCase.execute(COMMAND)).rejects.toBeInstanceOf(ForbiddenError);
    expect(evidenceRepository.save).not.toHaveBeenCalled();
  });

  it('rejects a link that is not http or https', async () => {
    const { useCase, evidenceRepository } = createHarness();

    await expect(
      useCase.execute({ ...COMMAND, url: 'javascript:alert(1)' }),
    ).rejects.toBeInstanceOf(InvalidSessionEvidenceError);
    expect(evidenceRepository.save).not.toHaveBeenCalled();
  });

  it('rejects an unknown session', async () => {
    const { useCase, sessionRepository } = createHarness();
    sessionRepository.findByIdForUpdate.mockResolvedValue(null);

    await expect(useCase.execute(COMMAND)).rejects.toBeInstanceOf(SessionNotFoundError);
  });

  it('rejects when a linked process is closed', async () => {
    const { useCase, evidenceRepository } = createHarness({ status: 'CLOSED' });

    await expect(useCase.execute(COMMAND)).rejects.toBeInstanceOf(SessionExecutionNotOpenError);
    expect(evidenceRepository.save).not.toHaveBeenCalled();
  });

  it('rejects when the session reached the evidence limit', async () => {
    const { useCase, evidenceRepository } = createHarness({ count: 3, maxPerSession: 3 });

    await expect(useCase.execute(COMMAND)).rejects.toBeInstanceOf(SessionEvidenceLimitReachedError);
    expect(evidenceRepository.save).not.toHaveBeenCalled();
  });
});
