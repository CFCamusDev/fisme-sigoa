import type { MinutesDto } from '@sigoa/shared';
import { MinutesIdNotFoundError } from '../domain/errors/index.js';
import type {
  MinutesCatalogReader,
  MinutesContributionRepository,
  MinutesPermissionChecker,
  MinutesRepository,
  MinutesTemplateReader,
} from '../domain/ports/index.js';
import { buildMinutesDto } from './minutes-dto.js';
import type { MinutesSubmitBlockersResolver } from './submit-blockers-resolver.js';

export interface GetMinutesByIdDependencies {
  readonly minutesRepository: MinutesRepository;
  readonly contributionRepository: MinutesContributionRepository;
  readonly templateReader: MinutesTemplateReader;
  readonly catalogReader: MinutesCatalogReader;
  readonly permissionChecker: MinutesPermissionChecker;
  readonly submitBlockersResolver: MinutesSubmitBlockersResolver;
}

export interface GetMinutesByIdQuery {
  readonly actorId: string;
  readonly minutesId: string;
}

/**
 * Consulta un acta por su id en cualquier estado, incluida una original Anulada con el enlace a su
 * corrección (HU-046, CA2, RF-046). Solo lectura.
 */
export class GetMinutesByIdUseCase {
  constructor(private readonly deps: GetMinutesByIdDependencies) {}

  async execute(query: GetMinutesByIdQuery): Promise<MinutesDto> {
    await this.deps.permissionChecker.assertAllowed({
      actorId: query.actorId,
      permission: 'acta.ver',
      scope: 'GLOBAL',
    });

    const minutes = await this.deps.minutesRepository.findById(query.minutesId);
    if (!minutes) {
      throw new MinutesIdNotFoundError(query.minutesId);
    }

    const [contributions, template] = await Promise.all([
      this.deps.contributionRepository.listByMinutesId(minutes.id),
      this.deps.templateReader.findVersionSummary(minutes.templateVersionId),
    ]);
    if (!template) {
      throw new MinutesIdNotFoundError(query.minutesId);
    }

    const targets =
      minutes.status === 'DRAFT'
        ? await this.deps.catalogReader.listTargets(minutes.programId)
        : [];
    const submitBlockers = await this.deps.submitBlockersResolver.resolve(minutes);
    return buildMinutesDto(minutes, contributions, template, targets, submitBlockers);
  }
}
