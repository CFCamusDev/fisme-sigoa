import type { AuditLogger } from '../../../shared/audit/audit-logger.js';
import type { UnitOfWork } from '../../../shared/unit-of-work/unit-of-work.js';
import {
  NoResultsDataError,
  ResultsClosedError,
  ResultsSemesterNotFoundError,
  ResultsVersionConflictError,
} from '../domain/errors/results-errors.js';
import type { AttributeResultRepository } from '../domain/ports/attribute-result-repository.js';
import type { ResultsPermissionChecker } from '../domain/ports/results-permission-checker.js';
import type { ResultsSemesterReader } from '../domain/ports/results-semester-reader.js';
import type { AttributeResultsCalculator } from './attribute-results-calculator.js';
import { buildAttributeResultsDto, summarizeAttributeResults } from './attribute-results-dto.js';
import type {
  RecalculateAttributeResultsCommand,
  RecalculateAttributeResultsResult,
} from './recalculate-attribute-results.types.js';

export interface RecalculateAttributeResultsDependencies {
  readonly permissionChecker: ResultsPermissionChecker;
  readonly semesterReader: ResultsSemesterReader;
  readonly repository: AttributeResultRepository;
  readonly calculator: AttributeResultsCalculator;
  readonly unitOfWork: UnitOfWork;
  readonly auditLogger: AuditLogger;
}

/**
 * Recalcula los resultados por AG con los datos y parámetros vigentes (RF-061). La corrección no
 * edita lo guardado: inserta la versión siguiente que referencia a la anterior (RN-007, D2). Solo
 * gana quien parte de la versión vigente (`baseVersion`); un semestre cerrado no se recalcula (D4).
 */
export class RecalculateAttributeResultsUseCase {
  constructor(private readonly deps: RecalculateAttributeResultsDependencies) {}

  async execute(
    command: RecalculateAttributeResultsCommand,
  ): Promise<RecalculateAttributeResultsResult> {
    return this.deps.unitOfWork.run(async () => {
      await this.deps.permissionChecker.assertAllowed({
        actorId: command.actorId,
        permission: 'resultado.recalcular',
        scope: 'GLOBAL',
        ...(command.meta ? { meta: command.meta } : {}),
      });

      const semester = await this.deps.semesterReader.findByCode(command.semesterCode);
      if (!semester) {
        throw new ResultsSemesterNotFoundError(command.semesterCode);
      }
      if (semester.closed) {
        throw new ResultsClosedError(semester.code);
      }

      // Bloqueo del semestre: la versión vigente se lee dentro de la transacción (sin TOCTOU).
      await this.deps.repository.lockSemester(semester.id);
      const previous = await this.deps.repository.listCurrent(semester.id);
      const currentVersion = previous[0]?.version ?? 0;
      if (currentVersion !== command.baseVersion) {
        throw new ResultsVersionConflictError(command.baseVersion, currentVersion);
      }

      const { items, pendingMeasurements } = await this.deps.calculator.calculate(semester);
      if (items.length === 0) {
        throw new NoResultsDataError(semester.code, pendingMeasurements);
      }

      const inserted = await this.deps.repository.insertVersion({
        semesterId: semester.id,
        version: currentVersion + 1,
        calculatedBy: command.actorId,
        calculatedAt: new Date(),
        items,
      });
      const result = buildAttributeResultsDto(semester, inserted);

      await this.deps.auditLogger.log({
        action: previous.length === 0 ? 'CREATE' : 'UPDATE',
        entity: 'AttributeResult',
        entityId: semester.id,
        actor: command.actorId,
        ip: command.ip,
        before:
          previous.length === 0
            ? null
            : summarizeAttributeResults(buildAttributeResultsDto(semester, previous)),
        after: summarizeAttributeResults(result),
      });

      return result;
    });
  }
}
