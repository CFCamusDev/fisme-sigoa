import type { PrismaClient } from '../../shared/prisma/generated/client.js';
import { createReviewedMeasurementFixture } from './course-measurements.js';
import { createTeacherFixture } from './course-offerings.js';

export interface ReviewedAttributeScenarioOptions {
  readonly achieved?: number;
  readonly evaluated?: number;
}

export interface ReviewedAttributeScenario {
  readonly semesterId: string;
  readonly semesterCode: string;
  readonly attributeId: string;
  readonly measurementId: string;
  readonly indicatorId: string;
}

/**
 * Semestre con una medición Revisada y su `IndicatorResult` ya persistido (como deja el Anexo 11
 * de HU-060): fuente mínima del logro directo de un AG (HU-061).
 */
export async function createReviewedAttributeScenario(
  prisma: PrismaClient,
  options: ReviewedAttributeScenarioOptions = {},
): Promise<ReviewedAttributeScenario> {
  const achieved = options.achieved ?? 15;
  const evaluated = options.evaluated ?? 20;
  const teacher = await createTeacherFixture(prisma, { roleCode: null });
  const fixture = await createReviewedMeasurementFixture(prisma, {
    teacherId: teacher.teacherId,
    achieved,
    evaluated,
  });
  const offering = await prisma.courseOffering.findUniqueOrThrow({
    where: { id: fixture.courseOfferingId },
    select: { semester: { select: { id: true, code: true } } },
  });
  const indicator = await prisma.indicator.findUniqueOrThrow({
    where: { id: fixture.indicatorId },
    select: { attributeId: true },
  });
  await prisma.indicatorResult.create({
    data: {
      measurementId: fixture.measurementId,
      indicatorId: fixture.indicatorId,
      achievedCount: achieved,
      notAchievedCount: evaluated - achieved,
      evaluatedCount: evaluated,
      percentage: (achieved / evaluated) * 100,
      threshold: 14,
      target: 70,
    },
  });

  return {
    semesterId: offering.semester.id,
    semesterCode: offering.semester.code,
    attributeId: indicator.attributeId,
    measurementId: fixture.measurementId,
    indicatorId: fixture.indicatorId,
  };
}
