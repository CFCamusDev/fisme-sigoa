import { createHash } from 'node:crypto';
import { beforeEach, describe, expect, it } from 'vitest';
import { mock, type MockProxy } from 'vitest-mock-extended';
import { InMemoryAuditLogger } from '../../../shared/audit/in-memory-audit-logger.js';
import { ForbiddenError } from '../../../shared/errors/app-error.js';
import type { UnitOfWork } from '../../../shared/unit-of-work/unit-of-work.js';
import type { Minutes } from '../domain/entities/minutes.js';
import {
  MinutesIdNotFoundError,
  MinutesSignedFileIntegrityError,
  MinutesSignedFileNotAvailableError,
  MinutesSignedFileUnavailableError,
} from '../domain/errors/index.js';
import type {
  MinutesPermissionChecker,
  MinutesRepository,
  MinutesSignedFileStorage,
} from '../domain/ports/index.js';
import { DownloadMinutesSignedPdfUseCase } from './download-minutes-signed-pdf.js';

const PDF_BYTES = Buffer.from('%PDF-1.4\n% acta firmada de prueba\n');
const PDF_SHA256 = createHash('sha256').update(PDF_BYTES).digest('hex');

function makeMinutes(overrides: Partial<Minutes> = {}): Minutes {
  const now = new Date('2026-12-10T10:00:00.000Z');
  return {
    id: 'min-1',
    sessionId: 'sess-1',
    number: 'AM-EPIS-01/2026',
    version: 1,
    status: 'SIGNED',
    templateVersionId: 'tpl-1',
    generalData: {
      sessionDate: '2026-12-10',
      startTime: '10:00',
      modality: 'VIRTUAL',
      stakeholderType: 'EMPLOYER',
      stakeholderListId: 'list-1',
      executionIds: ['exec-1'],
      attendees: [{ listMemberId: 'mem-1', fullName: 'Ana Pérez', position: 'Gerente' }],
      participationPercent: 100,
    },
    agenda: ['Agenda 1'],
    agreements: ['Acuerdo 1'],
    reviewSnapshot: null,
    signature: {
      signedAt: now,
      signedById: 'user-pres',
      file: {
        provider: 'cloudinary',
        publicId: 'minutes-signed/acta-1',
        url: 'https://storage.example.test/minutes-signed/acta-1.pdf',
        mimeType: 'application/pdf',
        sizeBytes: PDF_BYTES.length,
        sha256: PDF_SHA256,
      },
    },
    voidReason: null,
    voidedAt: null,
    voidedById: null,
    replacesMinutesId: null,
    createdBy: 'user-1',
    updatedBy: null,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

describe('DownloadMinutesSignedPdfUseCase (HU-096, T-096-30)', () => {
  let minutesRepository: MockProxy<MinutesRepository>;
  let signedFileStorage: MockProxy<MinutesSignedFileStorage>;
  let permissionChecker: MockProxy<MinutesPermissionChecker>;
  let unitOfWork: MockProxy<UnitOfWork>;
  let auditLogger: InMemoryAuditLogger;
  let useCase: DownloadMinutesSignedPdfUseCase;

  beforeEach(() => {
    minutesRepository = mock<MinutesRepository>();
    signedFileStorage = mock<MinutesSignedFileStorage>();
    permissionChecker = mock<MinutesPermissionChecker>();
    unitOfWork = mock<UnitOfWork>();
    auditLogger = new InMemoryAuditLogger();

    permissionChecker.assertAllowed.mockResolvedValue();
    unitOfWork.run.mockImplementation(async (work) => work());
    minutesRepository.findById.mockResolvedValue(makeMinutes());
    signedFileStorage.read.mockResolvedValue(PDF_BYTES);

    useCase = new DownloadMinutesSignedPdfUseCase({
      minutesRepository,
      signedFileStorage,
      permissionChecker,
      unitOfWork,
      auditLogger,
    });
  });

  it('returns the stored bytes when the hash matches', async () => {
    const result = await useCase.execute({
      actorId: 'user-1',
      minutesId: 'min-1',
      ip: '127.0.0.1',
    });

    expect(result.pdf).toEqual(PDF_BYTES);
    expect(result.fileName).toBe('acta-am-epis-01-2026-firmada.pdf');
    expect(permissionChecker.assertAllowed).toHaveBeenCalledWith({
      actorId: 'user-1',
      permission: 'documento.descargar',
      scope: 'GLOBAL',
    });
  });

  it('rejects a tampered file with an integrity error', async () => {
    signedFileStorage.read.mockResolvedValue(Buffer.from('%PDF-1.4\n% altered\n'));

    await expect(useCase.execute({ actorId: 'user-1', minutesId: 'min-1' })).rejects.toThrow(
      MinutesSignedFileIntegrityError,
    );
    expect(auditLogger.events).toHaveLength(0);
  });

  it('returns 409 for a draft and an in-review minutes', async () => {
    minutesRepository.findById.mockResolvedValueOnce(
      makeMinutes({ status: 'DRAFT', signature: null }),
    );
    await expect(useCase.execute({ actorId: 'user-1', minutesId: 'min-1' })).rejects.toThrow(
      MinutesSignedFileNotAvailableError,
    );

    minutesRepository.findById.mockResolvedValueOnce(
      makeMinutes({ status: 'IN_REVIEW', signature: null }),
    );
    await expect(useCase.execute({ actorId: 'user-1', minutesId: 'min-1' })).rejects.toThrow(
      MinutesSignedFileNotAvailableError,
    );
  });

  it('allows a voided minutes', async () => {
    minutesRepository.findById.mockResolvedValueOnce(
      makeMinutes({
        status: 'VOIDED',
        voidReason: 'Anulada por error',
        voidedAt: new Date('2026-12-11T10:00:00.000Z'),
        voidedById: 'user-pres',
      }),
    );

    const result = await useCase.execute({ actorId: 'user-1', minutesId: 'min-1' });

    expect(result.pdf).toEqual(PDF_BYTES);
    expect(auditLogger.events).toHaveLength(1);
  });

  it('audits the download before returning', async () => {
    await useCase.execute({ actorId: 'user-1', minutesId: 'min-1', ip: '10.0.0.1' });

    expect(auditLogger.events).toEqual([
      {
        actor: 'user-1',
        action: 'DOWNLOAD',
        entity: 'Minutes',
        entityId: 'min-1',
        ip: '10.0.0.1',
        before: null,
        after: {
          kind: 'SIGNED_FILE',
          number: 'AM-EPIS-01/2026',
          sha256: PDF_SHA256,
          sizeBytes: PDF_BYTES.length,
        },
      },
    ]);
  });

  it('does not return the file when the audit fails', async () => {
    unitOfWork.run.mockRejectedValueOnce(new Error('DB write error'));

    await expect(useCase.execute({ actorId: 'user-1', minutesId: 'min-1' })).rejects.toThrow(
      'DB write error',
    );
  });

  it('maps a missing file to unavailable', async () => {
    signedFileStorage.read.mockResolvedValueOnce(null);

    await expect(useCase.execute({ actorId: 'user-1', minutesId: 'min-1' })).rejects.toThrow(
      MinutesSignedFileUnavailableError,
    );
  });

  it('throws not found when minutes does not exist and forbidden without permission', async () => {
    minutesRepository.findById.mockResolvedValueOnce(null);
    await expect(useCase.execute({ actorId: 'user-1', minutesId: 'missing' })).rejects.toThrow(
      MinutesIdNotFoundError,
    );

    permissionChecker.assertAllowed.mockRejectedValueOnce(new ForbiddenError('Sin permiso'));
    await expect(useCase.execute({ actorId: 'user-2', minutesId: 'min-1' })).rejects.toThrow(
      ForbiddenError,
    );
  });
});
