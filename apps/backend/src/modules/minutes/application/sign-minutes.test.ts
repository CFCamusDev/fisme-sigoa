import { describe, expect, it, vi } from 'vitest';
import { mock } from 'vitest-mock-extended';
import type { AuditLogger } from '../../../shared/audit/audit-logger.js';
import { ForbiddenError, ValidationError } from '../../../shared/errors/app-error.js';
import type { UnitOfWork } from '../../../shared/unit-of-work/unit-of-work.js';
import {
  Minutes,
  type MinutesProps,
  type MinutesSignedFile,
  type MinutesStatus,
} from '../domain/entities/minutes.js';
import {
  MinutesExecutionClosedError,
  MinutesIdNotFoundError,
  MinutesNotInReviewError,
  MinutesNotSignedError,
  MinutesStaleError,
} from '../domain/errors/index.js';
import type {
  MinutesContributionRepository,
  MinutesPermissionChecker,
  MinutesRepository,
  MinutesSignedFileStorage,
  MinutesSource,
  MinutesSourceReader,
  MinutesTemplateReader,
} from '../domain/ports/index.js';
import { SignMinutesUseCase } from './sign-minutes.js';

const CREATED = new Date('2026-12-10T10:00:00.000Z');
const IN_REVIEW_AT = new Date('2026-12-12T09:00:00.000Z');
const NOW = new Date('2026-12-14T16:45:00.000Z');
const TEMPLATE = { id: 'tv-1', number: 2, templateCode: 'ACTA', templateName: 'Acta de sesión' };
const PDF = Buffer.from('%PDF-1.4\n% acta firmada de prueba\n');

const UPLOADED: MinutesSignedFile = {
  provider: 'in-memory',
  publicId: 'minutes-signed/file-1',
  url: 'memory://minutes-signed/file-1',
  mimeType: 'application/pdf',
  sizeBytes: PDF.length,
  sha256: 'd'.repeat(64),
};

function buildMinutes(
  status: MinutesStatus = 'IN_REVIEW',
  overrides: Partial<MinutesProps> = {},
): Minutes {
  return Minutes.restore({
    id: 'min-1',
    sessionId: 'sess-1',
    programId: 'prog-1',
    year: 2026,
    sequence: 1,
    number: 'AM-EPIS-01/2026',
    status,
    templateVersionId: 'tv-1',
    content: {
      schemaVersion: 1,
      general: {
        sessionDate: '2026-12-10',
        startTime: '10:00',
        modality: 'IN_PERSON',
        meetingUrl: null,
        recordingUrl: null,
        convenedBy: 'Persona Convocante',
      },
      agenda: [{ number: 1, item: 'Revisión' }],
      attendees: [],
      results: [],
    },
    reviewSnapshot: null,
    returnComment: null,
    signature: null,
    correctedMinutesId: null,
    correctionReason: null,
    replacedByMinutesId: null,
    createdBy: 'user-1',
    createdAt: CREATED,
    updatedAt: IN_REVIEW_AT,
    ...overrides,
  });
}

function buildSource(executionStatus = 'IN_PROGRESS'): MinutesSource {
  return {
    sessionId: 'sess-1',
    session: { sessionDate: new Date('2026-12-10T00:00:00.000Z') },
    executions: [{ status: executionStatus }],
  } as unknown as MinutesSource;
}

function setup(
  options: {
    minutes?: Minutes | null;
    executionStatus?: string;
    signSaved?: boolean;
    discardFails?: boolean;
  } = {},
) {
  const minutesRepository = mock<MinutesRepository>();
  const contributionRepository = mock<MinutesContributionRepository>();
  const sourceReader = mock<MinutesSourceReader>();
  const templateReader = mock<MinutesTemplateReader>();
  const fileStorage = mock<MinutesSignedFileStorage>();
  const permissionChecker = mock<MinutesPermissionChecker>();
  const auditLogger = mock<AuditLogger>();
  const logger = { error: vi.fn() };
  const unitOfWork: UnitOfWork = { run: vi.fn(async (work) => await work()) };

  minutesRepository.findById.mockResolvedValue(
    options.minutes === undefined ? buildMinutes() : options.minutes,
  );
  minutesRepository.sign.mockResolvedValue(options.signSaved ?? true);
  contributionRepository.listByMinutesId.mockResolvedValue([]);
  sourceReader.read.mockResolvedValue(buildSource(options.executionStatus ?? 'IN_PROGRESS'));
  templateReader.findVersionSummary.mockResolvedValue(TEMPLATE);
  fileStorage.upload.mockResolvedValue(UPLOADED);
  if (options.discardFails) {
    fileStorage.discard.mockRejectedValue(new Error('proveedor caído'));
  }

  const useCase = new SignMinutesUseCase({
    minutesRepository,
    contributionRepository,
    sourceReader,
    templateReader,
    fileStorage,
    permissionChecker,
    unitOfWork,
    auditLogger,
    logger,
    clock: () => NOW,
  });

  return { useCase, minutesRepository, fileStorage, permissionChecker, auditLogger, logger };
}

const command = {
  actorId: 'user-pres',
  ip: '127.0.0.1',
  minutesId: 'min-1',
  expectedUpdatedAt: IN_REVIEW_AT,
  content: PDF,
  mimeType: 'application/pdf',
};

describe('SignMinutesUseCase', () => {
  it('stores the pdf hash, marks the minutes signed and audits the transition', async () => {
    const { useCase, minutesRepository, fileStorage, permissionChecker, auditLogger } = setup();

    const dto = await useCase.execute(command);

    expect(permissionChecker.assertAllowed).toHaveBeenCalledWith({
      actorId: 'user-pres',
      permission: 'acta.firmar',
      scope: 'GLOBAL',
    });
    expect(fileStorage.upload).toHaveBeenCalledWith({
      content: PDF,
      originalName: 'AM-EPIS-01-2026-firmada.pdf',
      mimeType: 'application/pdf',
    });
    const [signed, params] = minutesRepository.sign.mock.calls[0]!;
    expect(signed.status).toBe('SIGNED');
    expect(signed.signature).toEqual({ signedAt: NOW, signedBy: 'user-pres', file: UPLOADED });
    expect(params).toEqual({ expectedUpdatedAt: IN_REVIEW_AT, updatedBy: 'user-pres' });
    expect(dto.status).toBe('SIGNED');
    expect(dto.signature).toEqual({
      signedAt: NOW.toISOString(),
      signedById: 'user-pres',
      sha256: UPLOADED.sha256,
      sizeBytes: PDF.length,
    });
    expect(auditLogger.log).toHaveBeenCalledWith({
      action: 'STATE_CHANGE',
      entity: 'Minutes',
      entityId: 'min-1',
      actor: 'user-pres',
      ip: '127.0.0.1',
      before: { status: 'IN_REVIEW' },
      after: {
        status: 'SIGNED',
        sha256: UPLOADED.sha256,
        sizeBytes: PDF.length,
        signedAt: NOW.toISOString(),
      },
    });
    expect(fileStorage.discard).not.toHaveBeenCalled();
  });

  it('rejects a denied permission before reading or uploading anything', async () => {
    const { useCase, permissionChecker, minutesRepository, fileStorage } = setup();
    permissionChecker.assertAllowed.mockRejectedValue(new ForbiddenError('Sin permiso'));

    await expect(useCase.execute(command)).rejects.toBeInstanceOf(ForbiddenError);

    expect(minutesRepository.findById).not.toHaveBeenCalled();
    expect(fileStorage.upload).not.toHaveBeenCalled();
  });

  it.each([
    ['an empty body', Buffer.alloc(0), 'application/pdf'],
    ['a file that is not a pdf', Buffer.from('no soy un pdf'), 'application/pdf'],
    ['another mime type', PDF, 'image/png'],
  ])('rejects %s without uploading', async (_name, content, mimeType) => {
    const { useCase, fileStorage, minutesRepository } = setup();

    await expect(useCase.execute({ ...command, content, mimeType })).rejects.toBeInstanceOf(
      ValidationError,
    );

    expect(fileStorage.upload).not.toHaveBeenCalled();
    expect(minutesRepository.sign).not.toHaveBeenCalled();
  });

  it('rejects a pdf above the size limit without uploading', async () => {
    const { useCase, fileStorage } = setup();
    const big = Buffer.concat([Buffer.from('%PDF'), Buffer.alloc(10 * 1024 * 1024)]);

    await expect(useCase.execute({ ...command, content: big })).rejects.toBeInstanceOf(
      ValidationError,
    );

    expect(fileStorage.upload).not.toHaveBeenCalled();
  });

  it('rejects unknown minutes without uploading', async () => {
    const { useCase, fileStorage } = setup({ minutes: null });

    await expect(useCase.execute(command)).rejects.toBeInstanceOf(MinutesIdNotFoundError);

    expect(fileStorage.upload).not.toHaveBeenCalled();
  });

  it.each<MinutesStatus>(['DRAFT', 'SIGNED', 'VOIDED'])(
    'rejects signing minutes in %s status without uploading',
    async (status) => {
      const { useCase, fileStorage, minutesRepository, auditLogger } = setup({
        minutes: buildMinutes(status),
      });

      await expect(useCase.execute(command)).rejects.toBeInstanceOf(MinutesNotInReviewError);

      expect(fileStorage.upload).not.toHaveBeenCalled();
      expect(minutesRepository.sign).not.toHaveBeenCalled();
      expect(auditLogger.log).not.toHaveBeenCalled();
    },
  );

  it.each(['CLOSED', 'VOIDED'])(
    'rejects signing when a process of the session is %s',
    async (executionStatus) => {
      const { useCase, fileStorage } = setup({ executionStatus });

      await expect(useCase.execute(command)).rejects.toBeInstanceOf(MinutesExecutionClosedError);

      expect(fileStorage.upload).not.toHaveBeenCalled();
    },
  );

  it('rejects a stale updatedAt before uploading', async () => {
    const { useCase, fileStorage } = setup();

    await expect(
      useCase.execute({ ...command, expectedUpdatedAt: new Date('2026-12-11T00:00:00.000Z') }),
    ).rejects.toBeInstanceOf(MinutesStaleError);

    expect(fileStorage.upload).not.toHaveBeenCalled();
  });

  it('discards the uploaded file and skips the audit when another signature wins', async () => {
    const { useCase, fileStorage, auditLogger } = setup({ signSaved: false });

    await expect(useCase.execute(command)).rejects.toBeInstanceOf(MinutesStaleError);

    expect(fileStorage.discard).toHaveBeenCalledWith(UPLOADED.publicId);
    expect(auditLogger.log).not.toHaveBeenCalled();
  });

  it('keeps the original error and logs the orphan when discarding the file fails', async () => {
    const { useCase, logger } = setup({ signSaved: false, discardFails: true });

    await expect(useCase.execute(command)).rejects.toBeInstanceOf(MinutesStaleError);

    expect(logger.error).toHaveBeenCalledWith(
      { publicId: UPLOADED.publicId, error: 'proveedor caído' },
      'No se pudo descartar el PDF firmado de un acta',
    );
  });

  it('discards the uploaded file when the audit fails', async () => {
    const { useCase, fileStorage, auditLogger } = setup();
    auditLogger.log.mockRejectedValue(new Error('auditoría caída'));

    await expect(useCase.execute(command)).rejects.toThrow('auditoría caída');

    expect(fileStorage.discard).toHaveBeenCalledWith(UPLOADED.publicId);
  });
});

describe('SignMinutesUseCase signing a correction (HU-046)', () => {
  const ORIGINAL_UPDATED_AT = new Date('2026-12-11T08:00:00.000Z');

  function setupCorrection(options: { original?: Minutes | null; voidSaved?: boolean } = {}) {
    const ctx = setup();
    const correction = buildMinutes('IN_REVIEW', {
      id: 'min-2',
      number: 'AM-EPIS-02/2026',
      correctedMinutesId: 'min-1',
      correctionReason: 'Error de fecha',
    });
    const original =
      options.original === undefined
        ? buildMinutes('SIGNED', { updatedAt: ORIGINAL_UPDATED_AT })
        : options.original;
    ctx.minutesRepository.findById.mockImplementation(async (id: string) =>
      id === 'min-2' ? correction : original,
    );
    ctx.minutesRepository.transition.mockResolvedValue(options.voidSaved ?? true);
    return { ...ctx, correction };
  }

  const correctionCommand = { ...command, minutesId: 'min-2' };

  it('voids the corrected minutes in the same transaction when signing a correction', async () => {
    const { useCase, minutesRepository, auditLogger } = setupCorrection();

    const dto = await useCase.execute(correctionCommand);

    const [voided, params] = minutesRepository.transition.mock.calls[0]!;
    expect(voided.id).toBe('min-1');
    expect(voided.status).toBe('VOIDED');
    expect(params).toEqual({
      expectedStatus: 'SIGNED',
      expectedUpdatedAt: ORIGINAL_UPDATED_AT,
      updatedBy: 'user-pres',
    });
    expect(minutesRepository.transition.mock.invocationCallOrder[0]).toBeLessThan(
      minutesRepository.sign.mock.invocationCallOrder[0]!,
    );
    expect(dto.status).toBe('SIGNED');
    expect(auditLogger.log).toHaveBeenCalledTimes(2);
    expect(auditLogger.log).toHaveBeenCalledWith({
      action: 'STATE_CHANGE',
      entity: 'Minutes',
      entityId: 'min-1',
      actor: 'user-pres',
      ip: '127.0.0.1',
      before: { status: 'SIGNED' },
      after: { status: 'VOIDED', correctedBy: 'min-2' },
    });
  });

  it('does not touch any other minutes when signing minutes that correct nothing', async () => {
    const { useCase, minutesRepository, auditLogger } = setup();

    await useCase.execute(command);

    expect(minutesRepository.transition).not.toHaveBeenCalled();
    expect(auditLogger.log).toHaveBeenCalledTimes(1);
  });

  it('rolls back the signature when the original changed', async () => {
    const { useCase, minutesRepository, fileStorage, auditLogger } = setupCorrection({
      voidSaved: false,
    });

    await expect(useCase.execute(correctionCommand)).rejects.toBeInstanceOf(MinutesStaleError);

    expect(minutesRepository.sign).not.toHaveBeenCalled();
    expect(auditLogger.log).not.toHaveBeenCalled();
    expect(fileStorage.discard).toHaveBeenCalledWith(UPLOADED.publicId);
  });

  it('rejects signing a correction whose original is no longer signed', async () => {
    const { useCase, minutesRepository, fileStorage } = setupCorrection({
      original: buildMinutes('VOIDED'),
    });

    await expect(useCase.execute(correctionCommand)).rejects.toBeInstanceOf(MinutesNotSignedError);

    expect(minutesRepository.sign).not.toHaveBeenCalled();
    expect(fileStorage.discard).toHaveBeenCalledWith(UPLOADED.publicId);
  });

  it('rejects signing a correction whose original does not exist', async () => {
    const { useCase, minutesRepository } = setupCorrection({ original: null });

    await expect(useCase.execute(correctionCommand)).rejects.toBeInstanceOf(MinutesIdNotFoundError);

    expect(minutesRepository.sign).not.toHaveBeenCalled();
  });
});
