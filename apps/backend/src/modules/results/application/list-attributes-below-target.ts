import { ResultsSemesterNotFoundError } from '../domain/errors/results-errors.js';
import type { AttributeResultRepository } from '../domain/ports/attribute-result-repository.js';
import type { ResultsPermissionChecker } from '../domain/ports/results-permission-checker.js';
import type { ResultsSemesterReader } from '../domain/ports/results-semester-reader.js';
import { buildAttributesBelowTargetDto } from './attributes-below-target-dto.js';
import type {
  ListAttributesBelowTargetCommand,
  ListAttributesBelowTargetResult,
} from './list-attributes-below-target.types.js';

export interface ListAttributesBelowTargetDependencies {
  readonly permissionChecker: ResultsPermissionChecker;
  readonly semesterReader: ResultsSemesterReader;
  readonly repository: AttributeResultRepository;
}

/**
 * AG que no cumplen su meta en la versión vigente del semestre (RF-062, RS-062). Es una consulta
 * de solo lectura: lee lo ya guardado y no persiste ni audita (D2 del plan).
 */
export class ListAttributesBelowTargetUseCase {
  constructor(private readonly deps: ListAttributesBelowTargetDependencies) {}

  async execute(
    command: ListAttributesBelowTargetCommand,
  ): Promise<ListAttributesBelowTargetResult> {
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

    const stored = await this.deps.repository.listCurrent(semester.id);
    return buildAttributesBelowTargetDto(semester, stored);
  }
}
