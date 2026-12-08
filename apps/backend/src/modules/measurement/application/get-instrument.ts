import { isExampleInstrument } from '../domain/entities/instrument.js';
import { InstrumentNotFoundError } from '../domain/errors/instrument-errors.js';
import type { CriterionLevelRepository } from '../domain/ports/criterion-level-repository.js';
import type { InstrumentCriterionRepository } from '../domain/ports/instrument-criterion-repository.js';
import type { InstrumentObservationRepository } from '../domain/ports/instrument-observation-repository.js';
import type { InstrumentPermissionChecker } from '../domain/ports/instrument-permission-checker.js';
import type { InstrumentRepository } from '../domain/ports/instrument-repository.js';
import type { GetInstrumentQuery, GetInstrumentResult } from './get-instrument.types.js';
import { buildInstrumentDto } from './instrument-dto.js';

export interface GetInstrumentDependencies {
  readonly instrumentRepository: InstrumentRepository;
  readonly criterionRepository: InstrumentCriterionRepository;
  readonly levelRepository: CriterionLevelRepository;
  readonly observationRepository: InstrumentObservationRepository;
  readonly permissionChecker: InstrumentPermissionChecker;
}

/**
 * Obtiene el detalle completo de un instrumento (criterios y niveles) validando permisos
 * de lectura por curso o permiso general si es un ejemplo institucional (HU-055, INC-4).
 */
export class GetInstrumentUseCase {
  constructor(private readonly deps: GetInstrumentDependencies) {}

  async execute(query: GetInstrumentQuery): Promise<GetInstrumentResult> {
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

    const [criteria, levels, observation] = await Promise.all([
      this.deps.criterionRepository.listByInstrument(instrument.id),
      this.deps.levelRepository.listByInstrument(instrument.id),
      instrument.status === 'RETURNED'
        ? this.deps.observationRepository.findLatest(instrument.id)
        : Promise.resolve(null),
    ]);

    return {
      instrument: buildInstrumentDto({
        instrument,
        criteria,
        levels,
        observation,
      }),
    };
  }
}
