import { indicatorMappingDtoSchema } from '@sigoa/shared';
import { isExampleInstrument } from '../domain/entities/instrument.js';
import { InstrumentNotFoundError } from '../domain/errors/instrument-errors.js';
import type { CriterionLevelRepository } from '../domain/ports/criterion-level-repository.js';
import type { IndicatorCriterionRepository } from '../domain/ports/indicator-criterion-repository.js';
import type { IndicatorRepository } from '../domain/ports/indicator-repository.js';
import type { InstrumentAttributeReader } from '../domain/ports/instrument-attribute-reader.js';
import type { InstrumentCriterionRepository } from '../domain/ports/instrument-criterion-repository.js';
import type { InstrumentPermissionChecker } from '../domain/ports/instrument-permission-checker.js';
import type { InstrumentRepository } from '../domain/ports/instrument-repository.js';
import type {
  GetIndicatorMappingQuery,
  GetIndicatorMappingResult,
} from './get-indicator-mapping.types.js';
import { buildIndicatorMappingDto } from './indicator-mapping-dto.js';

export interface GetIndicatorMappingDependencies {
  readonly instrumentRepository: InstrumentRepository;
  readonly criterionRepository: InstrumentCriterionRepository;
  readonly levelRepository: CriterionLevelRepository;
  readonly indicatorRepository: IndicatorRepository;
  readonly indicatorCriterionRepository: IndicatorCriterionRepository;
  readonly attributeReader: InstrumentAttributeReader;
  readonly permissionChecker: InstrumentPermissionChecker;
}

/**
 * Obtiene el mapeo criterio ↔ indicador de un instrumento, sus criterios sin indicador,
 * la completitud del mapeo y los AG candidatos del curso (HU-056, INC-2, CA3).
 */
export class GetIndicatorMappingUseCase {
  constructor(private readonly deps: GetIndicatorMappingDependencies) {}

  async execute(query: GetIndicatorMappingQuery): Promise<GetIndicatorMappingResult> {
    const instrument = await this.deps.instrumentRepository.findById(query.instrumentId);

    if (!instrument) {
      await this.deps.permissionChecker.assertAllowedOnResource({
        actorId: query.actorId,
        permission: 'instrumento.ver',
        resource: { type: 'COURSE_OFFERING', id: query.instrumentId },
      });
      throw new InstrumentNotFoundError(query.instrumentId);
    }

    if (isExampleInstrument(instrument)) {
      await this.deps.permissionChecker.assertAllowed({
        actorId: query.actorId,
        permission: 'instrumento.ver',
        scope: 'OWN',
      });
    } else {
      await this.deps.permissionChecker.assertAllowedOnResource({
        actorId: query.actorId,
        permission: 'instrumento.ver',
        resource: { type: 'COURSE_OFFERING', id: instrument.courseOfferingId! },
      });
    }

    const [criteria, levels, indicators, links, availableAttributes] = await Promise.all([
      this.deps.criterionRepository.listByInstrument(instrument.id),
      this.deps.levelRepository.listByInstrument(instrument.id),
      this.deps.indicatorRepository.listByInstrument(instrument.id),
      this.deps.indicatorCriterionRepository.listByInstrument(instrument.id),
      isExampleInstrument(instrument)
        ? Promise.resolve([])
        : this.deps.attributeReader.listCourseAttributes(instrument.courseOfferingId!),
    ]);

    return indicatorMappingDtoSchema.parse(
      buildIndicatorMappingDto({
        criteria,
        levels,
        indicators,
        links,
        availableAttributes,
      }),
    );
  }
}
