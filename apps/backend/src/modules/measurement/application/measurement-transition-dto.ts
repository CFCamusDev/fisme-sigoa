import { measurementTransitionResponseSchema } from '@sigoa/shared';
import type { MeasurementTransitionResponseDto } from '@sigoa/shared';
import type { CourseMeasurement } from '../domain/entities/course-measurement.js';

/** Convierte la medición en el DTO de transición y lo valida antes de confirmar la transacción. */
export function buildMeasurementTransitionDto(
  measurement: CourseMeasurement,
): MeasurementTransitionResponseDto {
  return measurementTransitionResponseSchema.parse({
    id: measurement.id,
    courseOfferingId: measurement.courseOfferingId,
    instrumentId: measurement.instrumentId,
    status: measurement.status,
    observations: measurement.observations,
    submittedAt: measurement.submittedAt?.toISOString() ?? null,
    reviewedAt: measurement.reviewedAt?.toISOString() ?? null,
    parametersUsed: measurement.parametersUsed ? { ...measurement.parametersUsed } : null,
  });
}
