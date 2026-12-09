import type { AuditLogger } from '../../../shared/audit/audit-logger.js';
import type { UnitOfWork } from '../../../shared/unit-of-work/unit-of-work.js';
import { ResultsSemesterNotFoundError } from '../domain/errors/results-errors.js';
import type { AttributeResultRepository } from '../domain/ports/attribute-result-repository.js';
import type { ResultsPermissionChecker } from '../domain/ports/results-permission-checker.js';
import type { ResultsSemesterReader } from '../domain/ports/results-semester-reader.js';
import type { AttributeResultsCalculator } from './attribute-results-calculator.js';
import { buildAttributeResultsDto, summarizeAttributeResults } from './attribute-results-dto.js';
import type {
  CalculateAttributeResultsCommand,
  CalculateAttributeResultsResult,
} from './calculate-attribute-results.types.js';

export interface CalculateAttributeResultsDependencies {
  readonly permissionChecker: ResultsPermissionChecker;
  readonly semesterReader: ResultsSemesterReader;
  readonly repository: AttributeResultRepository;
  readonly calculator: AttributeResultsCalculator;
  readonly unitOfWork: UnitOfWork;
  readonly auditLogger: AuditLogger;
}

/**
 * Resultados por AG de un semestre (RF-061). El primer cálculo con datos guarda la versión 1 y
 * los siguientes devuelven lo guardado sin recalcular (CA3, D3). Se serializa con el bloqueo del
 * semestre: de varias lecturas simultáneas solo una persiste y las demás releen lo guardado.
 */
export class CalculateAttributeResultsUseCase {
  constructor(private readonly deps: CalculateAttributeResultsDependencies) {}

  async execute(
    command: CalculateAttributeResultsCommand,
  ): Promise<CalculateAttributeResultsResult> {
    return this.deps.unitOfWork.run(async () => {
      await this.deps.permissionChecker.assertAllowed({
        actorId: command.actorId,
        permission: 'resultado.ver',
        scope: 'GLOBAL',
        ...(command.meta ? { meta: command.meta } : {}),
      });

      const semester = await this.deps.semesterReader.findByCode(command.semesterCode);
      if (!semester) {
        throw new ResultsSemesterNotFoundError(command.semesterCode);
      }

      await this.deps.repository.lockSemester(semester.id);
      const stored = await this.deps.repository.listCurrent(semester.id);
      if (stored.length > 0) {
        return buildAttributeResultsDto(semester, stored);
      }

      const { items } = await this.deps.calculator.calculate(semester);
      if (items.length === 0) {
        return buildAttributeResultsDto(semester, []);
      }

      const inserted = await this.deps.repository.insertVersion({
        semesterId: semester.id,
        version: 1,
        calculatedBy: command.actorId,
        calculatedAt: new Date(),
        items,
      });
      const result = buildAttributeResultsDto(semester, inserted);

      await this.deps.auditLogger.log({
        action: 'CREATE',
        entity: 'AttributeResult',
        entityId: semester.id,
        actor: command.actorId,
        ip: command.ip,
        before: null,
        after: summarizeAttributeResults(result),
      });

      return result;
    });
  }
}
