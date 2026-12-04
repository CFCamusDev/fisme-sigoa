import { describe, expect, it } from 'vitest';
import { mock } from 'vitest-mock-extended';
import type { AuditLogger } from '../../../shared/audit/audit-logger.js';
import { ForbiddenError } from '../../../shared/errors/app-error.js';
import { InMemoryFileStorage } from '../../../shared/storage/in-memory-file-storage.js';
import type { UnitOfWork } from '../../../shared/unit-of-work/unit-of-work.js';
import { Session } from '../domain/entities/session.js';
import { SessionEvidence } from '../domain/entities/session-evidence.js';
import {
  SessionEvidenceFrozenError,
  SessionEvidenceNotFoundError,
  SessionExecutionNotOpenError,
} from '../domain/errors/index.js';
import type {
  SessionEvidenceFreezeChecker,
  SessionEvidenceRepository,
  SessionEvidenceStorage,
  SessionPermissionChecker,
  SessionProcessExecutionReader,
  SessionRepository,
} from '../domain/ports/index.js';
import { DeleteSessionEvidenceUseCase } from './delete-session-evidence.js';

const NOW = new Date('2026-12-02T15:00:00.000Z');

function createEvidenceStorage(fileStorage: InMemoryFileStorage): SessionEvidenceStorage {
  return {
    upload: async (input) => {
      const stored = await fileStorage.upload({
        content: input.content,
        originalName: input.originalName,
        mimeType: input.mimeType,
        folder: 'session-evidences',
      });
      return { ...stored };
    },
    discard: async (publicId) => {
      await fileStorage.delete(publicId);
    },
  };
}
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x01]);

function makeSession() {
  return Session.rehydrate({
    id: 'sess-1',
    stakeholderType: 'EMPLOYER',
    stakeholderListId: null,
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

async function harness(options: { failDiscard?: boolean } = {}) {
  const fileStorage = new InMemoryFileStorage();
  const realStorage = createEvidenceStorage(fileStorage);
  const file = await realStorage.upload({
    content: JPEG,
    originalName: 'foto.jpg',
    mimeType: 'image/jpeg',
  });
  const evidence = SessionEvidence.create({
    id: 'ev-1',
    sessionId: 'sess-1',
    kind: 'PHOTO',
    file,
    fileName: 'foto.jpg',
    description: 'Foto',
    uploadedBy: 'user-1',
    createdAt: NOW,
  });

  const evidenceStorage: SessionEvidenceStorage = options.failDiscard
    ? {
        upload: realStorage.upload.bind(realStorage),
        discard: async () => {
          throw new Error('cloud down');
        },
      }
    : realStorage;

  const evidenceRepository = mock<SessionEvidenceRepository>();
  evidenceRepository.findById.mockResolvedValue(evidence);
  evidenceRepository.deleteById.mockResolvedValue(true);

  const sessionRepository = mock<SessionRepository>();
  sessionRepository.findByIdForUpdate.mockResolvedValue(makeSession());

  const processExecutionReader = mock<SessionProcessExecutionReader>();
  processExecutionReader.findByIds.mockResolvedValue([
    { id: 'exec-1', name: 'Medición OE 2026', status: 'IN_PROGRESS' },
  ]);

  const freezeChecker = mock<SessionEvidenceFreezeChecker>();
  freezeChecker.findFrozenIds.mockResolvedValue(new Set());
  freezeChecker.releaseVoidedLinks.mockResolvedValue();

  const permissionChecker = mock<SessionPermissionChecker>();
  permissionChecker.assertAllowed.mockResolvedValue(undefined);
  const unitOfWork: UnitOfWork = {
    run: async <T>(work: () => Promise<T>): Promise<T> => await work(),
  };
  const auditLogger = mock<AuditLogger>();
  auditLogger.log.mockResolvedValue(undefined);
  const errors: Array<Record<string, unknown>> = [];

  const useCase = new DeleteSessionEvidenceUseCase({
    sessionRepository,
    processExecutionReader,
    evidenceRepository,
    freezeChecker,
    evidenceStorage,
    permissionChecker,
    unitOfWork,
    auditLogger,
    logger: { error: (obj) => errors.push(obj) },
  });

  return {
    useCase,
    evidence,
    fileStorage,
    evidenceRepository,
    freezeChecker,
    processExecutionReader,
    permissionChecker,
    auditLogger,
    errors,
  };
}

describe('DeleteSessionEvidenceUseCase', () => {
  it('deletes the evidence, audits it with the previous state and discards the file', async () => {
    const { useCase, evidence, fileStorage, evidenceRepository, auditLogger } = await harness();

    await useCase.execute({ actorId: 'user-2', ip: '127.0.0.1', evidenceId: 'ev-1' });

    expect(evidenceRepository.deleteById).toHaveBeenCalledWith('ev-1');
    expect(auditLogger.log).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'VOID',
        entity: 'Evidence',
        entityId: 'ev-1',
        actor: 'user-2',
        before: evidence.snapshot(),
        after: null,
      }),
    );
    expect(fileStorage.size).toBe(0);
  });

  it('denies the action without sesion.editar and changes nothing', async () => {
    const { useCase, permissionChecker, evidenceRepository, fileStorage } = await harness();
    permissionChecker.assertAllowed.mockRejectedValue(new ForbiddenError());

    await expect(useCase.execute({ actorId: 'user-2', evidenceId: 'ev-1' })).rejects.toBeInstanceOf(
      ForbiddenError,
    );

    expect(permissionChecker.assertAllowed).toHaveBeenCalledWith({
      actorId: 'user-2',
      permission: 'sesion.editar',
      scope: 'GLOBAL',
    });
    expect(evidenceRepository.deleteById).not.toHaveBeenCalled();
    expect(fileStorage.size).toBe(1);
  });

  it('fails when the evidence does not exist', async () => {
    const { useCase, evidenceRepository } = await harness();
    evidenceRepository.findById.mockResolvedValue(null);

    await expect(useCase.execute({ actorId: 'user-2', evidenceId: 'x' })).rejects.toBeInstanceOf(
      SessionEvidenceNotFoundError,
    );
  });

  it('fails without auditing or discarding when another deletion won the race', async () => {
    const { useCase, evidenceRepository, auditLogger, fileStorage } = await harness();
    evidenceRepository.deleteById.mockResolvedValue(false);

    await expect(useCase.execute({ actorId: 'user-2', evidenceId: 'ev-1' })).rejects.toBeInstanceOf(
      SessionEvidenceNotFoundError,
    );

    expect(auditLogger.log).not.toHaveBeenCalled();
    expect(fileStorage.size).toBe(1);
  });

  it('fails when a linked process is closed and keeps the evidence', async () => {
    const { useCase, processExecutionReader, evidenceRepository, fileStorage } = await harness();
    processExecutionReader.findByIds.mockResolvedValue([
      { id: 'exec-1', name: 'Medición OE 2026', status: 'CLOSED' },
    ]);

    await expect(useCase.execute({ actorId: 'user-2', evidenceId: 'ev-1' })).rejects.toBeInstanceOf(
      SessionExecutionNotOpenError,
    );

    expect(evidenceRepository.deleteById).not.toHaveBeenCalled();
    expect(fileStorage.size).toBe(1);
  });

  it('keeps the deletion and logs the public id when discarding the file fails', async () => {
    const { useCase, evidence, auditLogger, errors } = await harness({ failDiscard: true });

    await expect(
      useCase.execute({ actorId: 'user-2', evidenceId: 'ev-1' }),
    ).resolves.toBeUndefined();

    expect(auditLogger.log).toHaveBeenCalledTimes(1);
    expect(errors).toEqual([expect.objectContaining({ publicId: evidence.file?.publicId })]);
  });

  it('rejects deleting an evidence frozen in minutes under review or signed (CA2)', async () => {
    const { useCase, freezeChecker, evidenceRepository, fileStorage, auditLogger } =
      await harness();
    freezeChecker.findFrozenIds.mockResolvedValue(new Set(['ev-1']));

    await expect(useCase.execute({ actorId: 'user-2', evidenceId: 'ev-1' })).rejects.toThrow(
      'La evidencia forma parte de un acta en revisión o firmada',
    );
    await expect(useCase.execute({ actorId: 'user-2', evidenceId: 'ev-1' })).rejects.toBeInstanceOf(
      SessionEvidenceFrozenError,
    );

    expect(freezeChecker.releaseVoidedLinks).not.toHaveBeenCalled();
    expect(evidenceRepository.deleteById).not.toHaveBeenCalled();
    expect(auditLogger.log).not.toHaveBeenCalled();
    expect(fileStorage.size).toBe(1);
  });

  it('releases voided links before deleting the evidence', async () => {
    const { useCase, freezeChecker, evidenceRepository } = await harness();

    await useCase.execute({ actorId: 'user-2', evidenceId: 'ev-1' });

    expect(freezeChecker.releaseVoidedLinks).toHaveBeenCalledWith('ev-1');
    expect(evidenceRepository.deleteById).toHaveBeenCalledWith('ev-1');
  });
});
