import { ATTRIBUTE_HISTORY_MAX_POINTS } from '@sigoa/shared';
import { ResultsAttributeNotFoundError } from '../domain/errors/results-errors.js';
import type { AttributeResultRepository } from '../domain/ports/attribute-result-repository.js';
import type { ResultsAttributeReader } from '../domain/ports/results-attribute-reader.js';
import type { ResultsPermissionChecker } from '../domain/ports/results-permission-checker.js';
import type {
  GetAttributeHistoryCommand,
  GetAttributeHistoryResult,
} from './get-attribute-history.types.js';

export interface GetAttributeHistoryDependencies {
  readonly permissionChecker: ResultsPermissionChecker;
  readonly attributeReader: ResultsAttributeReader;
  readonly repository: AttributeResultRepository;
}

/**
 * Evolución de un AG por semestre con la meta de cada uno (RF-063). Consulta de solo lectura:
 * lee las versiones vigentes ya guardadas y no persiste ni audita (D2 del plan).
 */
export class GetAttributeHistoryUseCase {
  constructor(private readonly deps: GetAttributeHistoryDependencies) {}

  async execute(command: GetAttributeHistoryCommand): Promise<GetAttributeHistoryResult> {
    await this.deps.permissionChecker.assertAllowed({
      actorId: command.actorId,
      permission: 'resultado.ver',
      scope: 'GLOBAL',
      ...(command.meta ? { meta: command.meta } : {}),
    });

    const attribute = await this.deps.attributeReader.findById(command.attributeId);
    if (!attribute) {
      throw new ResultsAttributeNotFoundError();
    }

    const entries = await this.deps.repository.listHistory(
      attribute.code,
      ATTRIBUTE_HISTORY_MAX_POINTS,
    );

    return {
      attributeId: attribute.id,
      attributeCode: attribute.code,
      attributeName: attribute.name,
      points: entries.map((entry) => ({
        semesterCode: entry.semesterCode,
        version: entry.version,
        directAchievement: entry.directAchievement,
        indirectAchievement: entry.indirectAchievement,
        combinedAchievement: entry.combinedAchievement,
        target: entry.target,
        meetsTarget: entry.meetsTarget,
        incomplete: entry.incomplete,
      })),
    };
  }
}
