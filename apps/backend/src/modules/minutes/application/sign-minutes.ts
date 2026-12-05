import {
  MINUTES_SIGNED_PDF_MAX_BYTES,
  MINUTES_SIGNED_PDF_MIME_TYPE,
  type MinutesDto,
} from '@sigoa/shared';
import type { AuditLogger } from '../../../shared/audit/audit-logger.js';
import { validateFile } from '../../../shared/storage/file-validator.js';
import type { UnitOfWork } from '../../../shared/unit-of-work/unit-of-work.js';
import type { Minutes } from '../domain/entities/minutes.js';
import {
  MinutesExecutionClosedError,
  MinutesIdNotFoundError,
  MinutesNotInReviewError,
  MinutesStaleError,
} from '../domain/errors/index.js';
import type {
  MinutesContributionRepository,
  MinutesPermissionChecker,
  MinutesRepository,
  MinutesSignedFileStorage,
  MinutesSourceReader,
  MinutesTemplateReader,
} from '../domain/ports/index.js';
import { buildMinutesDto } from './minutes-dto.js';
import type { SignMinutesCommand } from './sign-minutes.types.js';

export interface SignMinutesLogger {
  error(obj: Record<string, unknown>, message: string): void;
}

export interface SignMinutesDependencies {
  readonly minutesRepository: MinutesRepository;
  readonly contributionRepository: MinutesContributionRepository;
  readonly sourceReader: MinutesSourceReader;
  readonly templateReader: MinutesTemplateReader;
  readonly fileStorage: MinutesSignedFileStorage;
  readonly permissionChecker: MinutesPermissionChecker;
  readonly unitOfWork: UnitOfWork;
  readonly auditLogger: AuditLogger;
  readonly logger?: SignMinutesLogger;
  readonly clock?: () => Date;
}

/**
 * Firma un acta En revisión con el PDF firmado (HU-045, RF-045, RS-020, RS-026). El archivo se valida y
 * se sube antes de la transacción y se descarta si esta falla; dentro de ella la actualización
 * condicional por estado y `updatedAt` deja un solo ganador entre firmas simultáneas (409 para el resto).
 */
export class SignMinutesUseCase {
  private readonly clock: () => Date;

  constructor(private readonly deps: SignMinutesDependencies) {
    this.clock = deps.clock ?? (() => new Date());
  }

  async execute(command: SignMinutesCommand): Promise<MinutesDto> {
    await this.deps.permissionChecker.assertAllowed({
      actorId: command.actorId,
      permission: 'acta.firmar',
      scope: 'GLOBAL',
    });

    // Formato real del archivo, antes de tocar la red.
    validateFile(
      {
        content: command.content,
        originalName: 'acta-firmada.pdf',
        mimeType: command.mimeType,
      },
      { allowedMimeTypes: [MINUTES_SIGNED_PDF_MIME_TYPE], maxBytes: MINUTES_SIGNED_PDF_MAX_BYTES },
    );

    // Comprobación previa (barata) para no subir un archivo que se va a rechazar; la decisión real
    // es la del UPDATE condicional dentro de la transacción.
    const current = await this.assertSignable(command.minutesId);
    if (current.updatedAt.getTime() !== command.expectedUpdatedAt.getTime()) {
      throw new MinutesStaleError();
    }

    const file = await this.deps.fileStorage.upload({
      content: command.content,
      originalName: `${current.number.replaceAll('/', '-')}-firmada.pdf`,
      mimeType: command.mimeType,
    });

    try {
      return await this.deps.unitOfWork.run(async () => {
        const minutes = await this.assertSignable(command.minutesId);
        const now = this.clock();
        const signed = minutes.sign({ signedBy: command.actorId, file }, now);

        // Una corrección anula a la original en la misma transacción (RF-046, CA2). Va primero: así la
        // corrección entra al índice de acta vigente de la sesión ya sin la original.
        const voidedOriginal = await this.voidCorrectedMinutes(minutes, command.actorId, now);

        const saved = await this.deps.minutesRepository.sign(signed, {
          expectedUpdatedAt: command.expectedUpdatedAt,
          updatedBy: command.actorId,
        });
        if (!saved) {
          throw new MinutesStaleError();
        }

        const [contributions, template] = await Promise.all([
          this.deps.contributionRepository.listByMinutesId(minutes.id),
          this.deps.templateReader.findVersionSummary(minutes.templateVersionId),
        ]);
        if (!template) {
          throw new MinutesIdNotFoundError(minutes.id);
        }

        const dto = buildMinutesDto(signed, contributions, template, []);

        await this.deps.auditLogger.log({
          action: 'STATE_CHANGE',
          entity: 'Minutes',
          entityId: minutes.id,
          actor: command.actorId,
          ip: command.ip ?? undefined,
          before: { status: minutes.status },
          after: {
            status: signed.status,
            sha256: file.sha256,
            sizeBytes: file.sizeBytes,
            signedAt: signed.signature?.signedAt.toISOString() ?? null,
          },
        });

        if (voidedOriginal) {
          await this.deps.auditLogger.log({
            action: 'STATE_CHANGE',
            entity: 'Minutes',
            entityId: voidedOriginal.id,
            actor: command.actorId,
            ip: command.ip ?? undefined,
            before: { status: 'SIGNED' },
            after: { status: voidedOriginal.status, correctedBy: minutes.id },
          });
        }

        return dto;
      });
    } catch (error) {
      await this.discardQuietly(file.publicId);
      throw error;
    }
  }

  /**
   * Si el acta es una corrección, anula la original (Firmada → Anulada) con actualización condicional.
   * Devuelve la original anulada, o `null` si el acta no corrige a ninguna.
   */
  private async voidCorrectedMinutes(
    minutes: Minutes,
    actorId: string,
    now: Date,
  ): Promise<Minutes | null> {
    if (!minutes.correctedMinutesId) {
      return null;
    }
    const original = await this.deps.minutesRepository.findById(minutes.correctedMinutesId);
    if (!original) {
      throw new MinutesIdNotFoundError(minutes.correctedMinutesId);
    }
    const voided = original.voidByCorrection(now);
    const saved = await this.deps.minutesRepository.transition(voided, {
      expectedStatus: 'SIGNED',
      expectedUpdatedAt: original.updatedAt,
      updatedBy: actorId,
    });
    if (!saved) {
      throw new MinutesStaleError();
    }
    return voided;
  }

  /** Lee el acta y comprueba que se puede firmar: En revisión y sin procesos cerrados o anulados. */
  private async assertSignable(minutesId: string): Promise<Minutes> {
    const minutes = await this.deps.minutesRepository.findById(minutesId);
    if (!minutes) {
      throw new MinutesIdNotFoundError(minutesId);
    }

    const source = await this.deps.sourceReader.read(minutes.sessionId);
    const hasClosedExecution = (source?.executions ?? []).some(
      (execution) => execution.status === 'CLOSED' || execution.status === 'VOIDED',
    );
    if (hasClosedExecution) {
      throw new MinutesExecutionClosedError('firmar');
    }
    if (minutes.status !== 'IN_REVIEW') {
      throw new MinutesNotInReviewError('firmar');
    }
    return minutes;
  }

  /** Descarta el archivo sin tapar el error original; un fallo del proveedor queda en el log. */
  private async discardQuietly(publicId: string): Promise<void> {
    try {
      await this.deps.fileStorage.discard(publicId);
    } catch (error) {
      this.deps.logger?.error(
        { publicId, error: error instanceof Error ? error.message : 'unknown' },
        'No se pudo descartar el PDF firmado de un acta',
      );
    }
  }
}
