import { createHash } from 'node:crypto';
import type { AuditLogger } from '../../../shared/audit/audit-logger.js';
import type { UnitOfWork } from '../../../shared/unit-of-work/unit-of-work.js';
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
import type {
  DownloadMinutesSignedPdfQuery,
  DownloadMinutesSignedPdfResult,
} from './download-minutes-signed-pdf.types.js';

export interface DownloadMinutesSignedPdfDependencies {
  readonly minutesRepository: MinutesRepository;
  readonly signedFileStorage: MinutesSignedFileStorage;
  readonly permissionChecker: MinutesPermissionChecker;
  readonly unitOfWork: UnitOfWork;
  readonly auditLogger: AuditLogger;
}

function buildSignedPdfFileName(minutesNumber: string): string {
  const safe = minutesNumber
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `acta-${safe || 'sin-numero'}-firmada.pdf`;
}

/**
 * Descarga el PDF escaneado y firmado originalmente (RF-045, RF-047, RS-063, RS-072),
 * verificando su integridad SHA-256 y registrando la auditoría DOWNLOAD antes de entregarlo.
 */
export class DownloadMinutesSignedPdfUseCase {
  constructor(private readonly deps: DownloadMinutesSignedPdfDependencies) {}

  async execute(query: DownloadMinutesSignedPdfQuery): Promise<DownloadMinutesSignedPdfResult> {
    await this.deps.permissionChecker.assertAllowed({
      actorId: query.actorId,
      permission: 'documento.descargar',
      scope: 'GLOBAL',
    });

    const minutes = await this.deps.minutesRepository.findById(query.minutesId);
    if (!minutes) {
      throw new MinutesIdNotFoundError(query.minutesId);
    }

    if (!minutes.signature) {
      throw new MinutesSignedFileNotAvailableError();
    }

    const content = await this.deps.signedFileStorage.read(minutes.signature.file);
    if (!content) {
      throw new MinutesSignedFileUnavailableError();
    }

    const actualSha256 = createHash('sha256').update(content).digest('hex');
    if (actualSha256 !== minutes.signature.file.sha256) {
      throw new MinutesSignedFileIntegrityError();
    }

    const signatureFile = minutes.signature.file;
    await this.deps.unitOfWork.run(async () => {
      await this.deps.auditLogger.log({
        actor: query.actorId,
        action: 'DOWNLOAD',
        entity: 'Minutes',
        entityId: minutes.id,
        ip: query.ip ?? undefined,
        before: null,
        after: {
          kind: 'SIGNED_FILE',
          number: minutes.number,
          sha256: signatureFile.sha256,
          sizeBytes: signatureFile.sizeBytes,
        },
      });
    });

    return {
      pdf: content,
      fileName: buildSignedPdfFileName(minutes.number),
    };
  }
}
