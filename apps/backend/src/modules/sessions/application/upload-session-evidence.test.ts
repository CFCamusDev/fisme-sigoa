import { EVIDENCE_MAX_BYTES } from '@sigoa/shared';
import { describe, expect, it } from 'vitest';
import { mock } from 'vitest-mock-extended';
import type { AuditLogger } from '../../../shared/audit/audit-logger.js';
import { ForbiddenError, ValidationError } from '../../../shared/errors/app-error.js';
import { computeSha256 } from '../../../shared/storage/file-hash.js';
import { InMemoryFileStorage } from '../../../shared/storage/in-memory-file-storage.js';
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
  SessionEvidenceStorage,
  SessionPermissionChecker,
  SessionProcessExecutionReader,
  SessionRepository,
} from '../domain/ports/index.js';
import { UploadSessionEvidenceUseCase } from './upload-session-evidence.js';
import type { UploadSessionEvidenceCommand } from './upload-session-evidence.types.js';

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

function jpeg(size: number): Buffer {
  const content = Buffer.alloc(size, 0x11);
  content[0] = 0xff;
  content[1] = 0xd8;
  content[2] = 0xff;
  return content;
}

function command(overrides: Partial<UploadSessionEvidenceCommand> = {}) {
  return {
    actorId: 'user-2',
    ip: '127.0.0.1',
    sessionId: 'sess-1',
    kind: 'PHOTO',
    description: 'Foto de la reunión',
    fileName: 'foto.jpg',
    mimeType: 'image/jpeg',
    content: jpeg(2 * 1024 * 1024),
    ...overrides,
  } satisfies UploadSessionEvidenceCommand;
}

function createHarness(options: { maxPerSession?: number; count?: number } = {}) {
  const sessionRepository = mock<SessionRepository>();
  sessionRepository.findById.mockResolvedValue(makeSession());
  sessionRepository.findByIdForUpdate.mockResolvedValue(makeSession());

  const processExecutionReader = mock<SessionProcessExecutionReader>();
  processExecutionReader.findByIds.mockResolvedValue([
    { id: 'exec-1', name: 'Medición OE 2026', status: 'IN_PROGRESS' },
  ]);

  const evidenceRepository = mock<SessionEvidenceRepository>();
  evidenceRepository.countBySession.mockResolvedValue(options.count ?? 0);
  evidenceRepository.save.mockResolvedValue(undefined);

  const fileStorage = new InMemoryFileStorage();
  const evidenceStorage = createEvidenceStorage(fileStorage);

  const permissionChecker = mock<SessionPermissionChecker>();
  permissionChecker.assertAllowed.mockResolvedValue(undefined);

  const unitOfWork: UnitOfWork = {
    run: async <T>(work: () => Promise<T>): Promise<T> => await work(),
  };
  const auditLogger = mock<AuditLogger>();
  auditLogger.log.mockResolvedValue(undefined);

  const useCase = new UploadSessionEvidenceUseCase({
    sessionRepository,
    processExecutionReader,
    evidenceRepository,
    evidenceStorage,
    permissionChecker,
    unitOfWork,
    auditLogger,
    idGenerator: () => 'ev-1',
    clock: () => NOW,
    maxPerSession: options.maxPerSession,
  });

  return {
    useCase,
    sessionRepository,
    processExecutionReader,
    evidenceRepository,
    fileStorage,
    permissionChecker,
    auditLogger,
  };
}

describe('UploadSessionEvidenceUseCase', () => {
  it('stores a 2 MB jpeg through the file storage with its sha256', async () => {
    const { useCase, fileStorage, evidenceRepository, auditLogger } = createHarness();
    const input = command();

    const dto = await useCase.execute(input);

    expect(dto).toMatchObject({
      id: 'ev-1',
      sessionId: 'sess-1',
      kind: 'PHOTO',
      description: 'Foto de la reunión',
      mimeType: 'image/jpeg',
      sizeBytes: 2 * 1024 * 1024,
      sha256: computeSha256(input.content),
      uploadedById: 'user-2',
    });
    expect(fileStorage.size).toBe(1);
    expect(evidenceRepository.save).toHaveBeenCalledTimes(1);
    expect(auditLogger.log).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'CREATE',
        entity: 'Evidence',
        entityId: 'ev-1',
        actor: 'user-2',
        before: null,
        after: expect.objectContaining({ sha256: computeSha256(input.content) }),
      }),
    );
  });

  it('checks the sesion.editar permission before anything else', async () => {
    const { useCase, permissionChecker, fileStorage } = createHarness();
    permissionChecker.assertAllowed.mockRejectedValue(new ForbiddenError());

    await expect(useCase.execute(command())).rejects.toBeInstanceOf(ForbiddenError);

    expect(permissionChecker.assertAllowed).toHaveBeenCalledWith({
      actorId: 'user-2',
      permission: 'sesion.editar',
      scope: 'GLOBAL',
    });
    expect(fileStorage.size).toBe(0);
  });

  it('rejects a disallowed type without touching the storage', async () => {
    const { useCase, fileStorage } = createHarness();

    await expect(
      useCase.execute(
        command({ mimeType: 'application/x-msdownload', fileName: 'virus.exe', kind: 'PDF' }),
      ),
    ).rejects.toBeInstanceOf(ValidationError);

    expect(fileStorage.size).toBe(0);
  });

  it('rejects a file over 10 MB and accepts one of exactly 10 MB', async () => {
    const { useCase, fileStorage } = createHarness();

    await expect(
      useCase.execute(command({ content: jpeg(EVIDENCE_MAX_BYTES + 1) })),
    ).rejects.toBeInstanceOf(ValidationError);
    expect(fileStorage.size).toBe(0);

    await expect(
      useCase.execute(command({ content: jpeg(EVIDENCE_MAX_BYTES) })),
    ).resolves.toMatchObject({ sizeBytes: EVIDENCE_MAX_BYTES });
  });

  it('rejects an empty file and a jpeg whose signature does not match', async () => {
    const { useCase } = createHarness();

    await expect(useCase.execute(command({ content: Buffer.alloc(0) }))).rejects.toBeInstanceOf(
      ValidationError,
    );
    await expect(
      useCase.execute(command({ content: Buffer.from('MZ-not-an-image') })),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it('rejects a pdf kind with an image and a missing description', async () => {
    const { useCase, fileStorage } = createHarness();

    await expect(useCase.execute(command({ kind: 'PDF' }))).rejects.toBeInstanceOf(
      InvalidSessionEvidenceError,
    );
    await expect(useCase.execute(command({ description: '   ' }))).rejects.toBeInstanceOf(
      InvalidSessionEvidenceError,
    );
    expect(fileStorage.size).toBe(0);
  });

  it('fails when the session does not exist', async () => {
    const { useCase, sessionRepository, fileStorage } = createHarness();
    sessionRepository.findById.mockResolvedValue(null);

    await expect(useCase.execute(command())).rejects.toBeInstanceOf(SessionNotFoundError);
    expect(fileStorage.size).toBe(0);
  });

  it('fails when a linked process is closed', async () => {
    const { useCase, processExecutionReader, fileStorage } = createHarness();
    processExecutionReader.findByIds.mockResolvedValue([
      { id: 'exec-1', name: 'Medición OE 2026', status: 'CLOSED' },
    ]);

    await expect(useCase.execute(command())).rejects.toBeInstanceOf(SessionExecutionNotOpenError);
    expect(fileStorage.size).toBe(0);
  });

  it('fails when the session already reached the evidence limit', async () => {
    const { useCase, fileStorage } = createHarness({ maxPerSession: 3, count: 3 });

    await expect(useCase.execute(command())).rejects.toBeInstanceOf(
      SessionEvidenceLimitReachedError,
    );
    expect(fileStorage.size).toBe(0);
  });

  it('discards the uploaded file and rethrows the original error when the transaction fails', async () => {
    const { useCase, evidenceRepository, fileStorage } = createHarness();
    const failure = new Error('db down');
    evidenceRepository.save.mockRejectedValue(failure);

    await expect(useCase.execute(command())).rejects.toBe(failure);

    expect(fileStorage.size).toBe(0);
  });

  it('discards the file when the limit is reached inside the transaction', async () => {
    const { useCase, evidenceRepository, fileStorage } = createHarness({ maxPerSession: 3 });
    evidenceRepository.countBySession.mockResolvedValueOnce(2).mockResolvedValueOnce(3);

    await expect(useCase.execute(command())).rejects.toBeInstanceOf(
      SessionEvidenceLimitReachedError,
    );

    expect(fileStorage.size).toBe(0);
    expect(evidenceRepository.save).not.toHaveBeenCalled();
  });
});
