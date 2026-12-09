import type { UnitOfWork } from '../../../shared/unit-of-work/unit-of-work.js';
import {
  CourseMeasurementNotFoundError,
  MeasurementNotReviewedError,
} from '../domain/errors/measurement-errors.js';
import type { CourseMeasurementRepository } from '../domain/ports/course-measurement-repository.js';
import type { MeasurementPermissionChecker } from '../domain/ports/measurement-permission-checker.js';
import {
  Annex11ResultsGenerator,
  type Annex11ResultsGeneratorDependencies,
} from './annex-11-results-generator.js';
import type { GenerateAnnex11Command, GenerateAnnex11Result } from './generate-annex-11.types.js';

export interface GenerateAnnex11Dependencies extends Annex11ResultsGeneratorDependencies {
  readonly permissionChecker: MeasurementPermissionChecker;
  readonly courseMeasurementRepository: CourseMeasurementRepository;
  readonly unitOfWork: UnitOfWork;
}

/**
 * Procesa la medición revisada de un curso para el Anexo 11: logrados, no logrados, evaluados,
 * porcentaje y meta por indicador, y el registro por estudiante (RF-060, RN-077, RN-078).
 * El umbral y la meta salen del snapshot de revisión (RS-054); el resultado por indicador se
 * persiste una sola vez, de forma idempotente, y se audita en la misma transacción (RS-020).
 */
export class GenerateAnnex11UseCase {
  private readonly generator: Annex11ResultsGenerator;

  constructor(private readonly deps: GenerateAnnex11Dependencies) {
    this.generator = new Annex11ResultsGenerator(deps);
  }

  async execute(command: GenerateAnnex11Command): Promise<GenerateAnnex11Result> {
    return this.deps.unitOfWork.run(async () => {
      const found = await this.deps.courseMeasurementRepository.findById(command.measurementId);
      if (!found) {
        throw new CourseMeasurementNotFoundError(command.measurementId);
      }

      await this.deps.permissionChecker.assertAllowedOnResource({
        actorId: command.actorId,
        permission: 'medicion.ver',
        resource: { type: 'COURSE_OFFERING', id: found.courseOfferingId },
      });

      // Bloqueo de la medición: serializa la primera generación concurrente (D3).
      const measurement = await this.deps.courseMeasurementRepository.findByIdForUpdate(found.id);
      if (!measurement) {
        throw new CourseMeasurementNotFoundError(command.measurementId);
      }
      if (measurement.status !== 'REVIEWED') {
        throw new MeasurementNotReviewedError(measurement.id);
      }

      return this.generator.generateForReviewed({
        measurement,
        actorId: command.actorId,
        ip: command.ip,
      });
    });
  }
}
