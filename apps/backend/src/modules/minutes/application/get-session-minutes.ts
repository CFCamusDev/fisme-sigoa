import type { MinutesDto } from '@sigoa/shared';
import { MinutesNotFoundError } from '../domain/errors/index.js';
import type {
  MinutesCatalogReader,
  MinutesContributionRepository,
  MinutesPermissionChecker,
  MinutesRepository,
  MinutesTemplateReader,
} from '../domain/ports/index.js';
import { buildMinutesDto } from './minutes-dto.js';

export interface GetSessionMinutesDependencies {
  readonly minutesRepository: MinutesRepository;
  readonly contributionRepository: MinutesContributionRepository;
  readonly templateReader: MinutesTemplateReader;
  readonly catalogReader: MinutesCatalogReader;
  readonly permissionChecker: MinutesPermissionChecker;
}

export interface GetSessionMinutesQuery {
  readonly actorId: string;
  readonly sessionId: string;
}

/** Consulta el acta vigente de una sesión con la versión de plantilla usada (HU-042, CA2, RN-004). */
export class GetSessionMinutesUseCase {
  constructor(private readonly deps: GetSessionMinutesDependencies) {}

  async execute(query: GetSessionMinutesQuery): Promise<MinutesDto> {
    await this.deps.permissionChecker.assertAllowed({
      actorId: query.actorId,
      permission: 'acta.ver',
      scope: 'GLOBAL',
    });

    const minutes = await this.deps.minutesRepository.findBySessionId(query.sessionId);
    if (!minutes) {
      throw new MinutesNotFoundError(query.sessionId);
    }

    const [contributions, template] = await Promise.all([
      this.deps.contributionRepository.listByMinutesId(minutes.id),
      this.deps.templateReader.findVersionSummary(minutes.templateVersionId),
    ]);
    if (!template) {
      throw new MinutesNotFoundError(query.sessionId);
    }

    const targets =
      minutes.status === 'DRAFT'
        ? await this.deps.catalogReader.listTargets(minutes.programId)
        : [];
    return buildMinutesDto(minutes, contributions, template, targets);
  }
}
