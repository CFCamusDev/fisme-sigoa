import type { SurveyResultPayload } from '@sigoa/shared';
import { describe, expect, it } from 'vitest';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import { createCatalogFixture } from '../../../../test/factories/catalog.js';
import { createReviewedMeasurementFixture } from '../../../../test/factories/course-measurements.js';
import { createTeacherFixture } from '../../../../test/factories/course-offerings.js';
import { createClosedSurveyRow } from '../../../../test/factories/closed-surveys.js';
import { createIndicatorFixture } from '../../../../test/factories/instruments.js';
import {
  createPlanAssessmentExecutionFixture,
  createPlanAssessmentFixture,
  createPlanAssessmentItemFixture,
} from '../../../../test/factories/plan-assessments.js';
import { createSessionFixture } from '../../../../test/factories/sessions.js';
import { PrismaAttributeGoalReader } from './prisma-attribute-goal-reader.js';
import { PrismaDirectAchievementReader } from './prisma-direct-achievement-reader.js';
import { PrismaIndirectAchievementReader } from './prisma-indirect-achievement-reader.js';
import { PrismaResultsSemesterReader } from './prisma-results-semester-reader.js';

let sessionMinute = 0;

/** Hora distinta por sesión: la sesión es única por tipo, fecha y hora. */
function nextStartTime(): string {
  sessionMinute += 1;
  return `${String(8 + Math.floor(sessionMinute / 60)).padStart(2, '0')}:${String(sessionMinute % 60).padStart(2, '0')}`;
}

describe('Results source readers (PostgreSQL real, HU-061, INC-1)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();
  const unitOfWork = new PrismaUnitOfWork(prisma);

  async function reviewedScenario(options: { achieved?: number; evaluated?: number } = {}) {
    const teacher = await createTeacherFixture(prisma, { roleCode: null });
    const fixture = await createReviewedMeasurementFixture(prisma, {
      teacherId: teacher.teacherId,
      ...options,
    });
    const offering = await prisma.courseOffering.findUniqueOrThrow({
      where: { id: fixture.courseOfferingId },
      select: { semesterId: true },
    });
    const indicator = await prisma.indicator.findUniqueOrThrow({
      where: { id: fixture.indicatorId },
      select: { attributeId: true },
    });
    return { ...fixture, semesterId: offering.semesterId, attributeId: indicator.attributeId };
  }

  function storeIndicatorResult(
    measurementId: string,
    indicatorId: string,
    achieved: number,
    evaluated: number,
    threshold = 14,
  ) {
    return prisma.indicatorResult.create({
      data: {
        measurementId,
        indicatorId,
        achievedCount: achieved,
        notAchievedCount: evaluated - achieved,
        evaluatedCount: evaluated,
        percentage: (achieved / evaluated) * 100,
        threshold,
        target: 70,
      },
    });
  }

  describe('PrismaDirectAchievementReader', () => {
    const reader = new PrismaDirectAchievementReader(unitOfWork);

    it('aggregates the reviewed indicator results of the attribute in the semester', async () => {
      const scenario = await reviewedScenario();
      const second = await createIndicatorFixture(prisma, {
        instrumentId: scenario.instrumentId,
        attributeId: scenario.attributeId,
        code: 'ID02',
      });
      await storeIndicatorResult(scenario.measurementId, scenario.indicatorId, 15, 20);
      await storeIndicatorResult(scenario.measurementId, second.id, 10, 20);

      const sources = await reader.listBySemester(scenario.semesterId);

      expect(sources).toEqual([
        {
          attributeId: scenario.attributeId,
          achieved: 25,
          evaluated: 40,
          thresholds: [14],
          measurementsConsidered: 1,
          pendingMeasurements: 0,
        },
      ]);
    });

    it('counts a reviewed measurement without stored indicator results as pending', async () => {
      const scenario = await reviewedScenario();

      const sources = await reader.listBySemester(scenario.semesterId);

      expect(sources).toEqual([
        {
          attributeId: scenario.attributeId,
          achieved: 0,
          evaluated: 0,
          thresholds: [],
          measurementsConsidered: 0,
          pendingMeasurements: 1,
        },
      ]);
    });

    it('ignores measurements that are not reviewed and other semesters', async () => {
      const scenario = await reviewedScenario();
      const other = await reviewedScenario();
      await storeIndicatorResult(other.measurementId, other.indicatorId, 5, 10);
      await prisma.courseMeasurement.update({
        where: { id: scenario.measurementId },
        data: { status: 'SENT' },
      });

      expect(await reader.listBySemester(scenario.semesterId)).toEqual([]);
    });
  });

  describe('PrismaIndirectAchievementReader', () => {
    const reader = new PrismaIndirectAchievementReader(unitOfWork);

    async function indirectScenario(year: number) {
      const catalog = await createCatalogFixture(prisma, {
        programId: `indirect-program-${year}`,
        attributeCount: 1,
      });
      const attribute = await prisma.graduateAttribute.findFirstOrThrow({
        where: { versionId: catalog.currentVersionId! },
      });
      const execution = await prisma.processExecution.create({
        data: {
          programId: catalog.programId,
          type: 'P623',
          name: `Medición indirecta ${year}`,
          year,
          catalogVersionId: catalog.currentVersionId!,
          status: 'IN_PROGRESS',
          createdBy: 'seed',
        },
      });
      const scale = await prisma.responseScale.create({
        data: {
          code: `SCALE_${year}`,
          name: 'Escala de evidencia',
          type: 'EVIDENCE',
          levels: {
            create: [
              { order: 1, label: 'Se evidencia totalmente', value: 4, countsAsAchievement: true },
              { order: 2, label: 'Se evidencia mayormente', value: 3, countsAsAchievement: true },
              { order: 3, label: 'Se evidencia poco', value: 2, countsAsAchievement: false },
              { order: 4, label: 'No se evidencia', value: 1, countsAsAchievement: false },
            ],
          },
        },
        include: { levels: { orderBy: { order: 'asc' } } },
      });
      const template = await prisma.template.create({
        data: {
          code: `ENC-${year}`,
          name: 'Plantilla de encuesta',
          type: 'SURVEY',
          versions: { create: { number: 1, status: 'DRAFT', content: '<p>Encuesta</p>' } },
        },
        include: { versions: true },
      });
      return {
        attribute,
        execution,
        scale,
        catalogVersionId: catalog.currentVersionId!,
        templateVersionId: template.versions[0]!.id,
      };
    }

    async function closeSurveyWithAnswers(
      scenario: Awaited<ReturnType<typeof indirectScenario>>,
      counts: readonly number[],
      processType: 'P623' | 'P613' = 'P623',
    ) {
      const session = await createSessionFixture(prisma, { startTime: nextStartTime() });
      const surveyId = await createClosedSurveyRow(prisma, {
        sessionId: session.sessionId,
        withResult: false,
      });
      const section = await prisma.surveySection.create({
        data: {
          surveyId,
          kind: 'PROCESS',
          title: 'Atributos del graduado',
          order: 1,
          processType,
          processExecutionId: scenario.execution.id,
          templateVersionId: scenario.templateVersionId,
          catalogVersionId: scenario.catalogVersionId,
          createdBy: 'seed',
        },
      });
      const question = await prisma.surveyQuestion.create({
        data: {
          sectionId: section.id,
          type: 'AG',
          graduateAttributeId: scenario.attribute.id,
          text: 'Enunciado del atributo',
          scaleId: scenario.scale.id,
          order: 1,
          createdBy: 'seed',
        },
      });
      const answered = counts.reduce((sum, count) => sum + count, 0);
      const payload: SurveyResultPayload = {
        items: [
          {
            questionId: question.id,
            sectionId: section.id,
            sectionTitle: section.title,
            kind: 'AG',
            code: scenario.attribute.code,
            statement: 'Enunciado del atributo',
            answered,
            unanswered: 0,
            hasResponses: answered > 0,
            levels: scenario.scale.levels.map((level, index) => ({
              scaleLevelId: level.id,
              label: level.label,
              value: level.value,
              count: counts[index] ?? 0,
              percentage: 0,
            })),
          },
        ],
        openAnswers: [],
      };
      await prisma.surveyResult.create({
        data: {
          surveyId,
          totalRespondents: answered,
          payload: payload as unknown as object,
          parametersSnapshot: { minParticipation: 1, answered },
          calculatedBy: 'seed',
          calculatedAt: new Date('2026-12-09T00:00:00.000Z'),
        },
      });
      return surveyId;
    }

    it('adds up the achievement levels of the closed indirect surveys', async () => {
      const scenario = await indirectScenario(2026);
      await closeSurveyWithAnswers(scenario, [3, 2, 4, 1]);
      await closeSurveyWithAnswers(scenario, [1, 1, 0, 0]);

      const sources = await reader.listBySemester({ semesterId: 'unused', year: 2026 });

      expect(sources).toEqual([
        { attributeId: scenario.attribute.id, achieved: 7, answered: 12, surveysConsidered: 2 },
      ]);
    });

    it('ignores surveys of another year, other processes and open surveys', async () => {
      const scenario = await indirectScenario(2026);
      await closeSurveyWithAnswers(scenario, [1, 0, 0, 0], 'P613');
      const session = await createSessionFixture(prisma, { startTime: nextStartTime() });
      await createClosedSurveyRow(prisma, { sessionId: session.sessionId, status: 'PUBLISHED' });

      expect(await reader.listBySemester({ semesterId: 'unused', year: 2026 })).toEqual([]);
      expect(await reader.listBySemester({ semesterId: 'unused', year: 2025 })).toEqual([]);
    });
  });

  describe('PrismaAttributeGoalReader', () => {
    const reader = new PrismaAttributeGoalReader(unitOfWork);

    it('reads weights and target from the approved plan assessment', async () => {
      const plan = await createPlanAssessmentFixture(prisma, { status: 'APPROVED' });
      const [attributeId, other] = plan.attributeIds;
      await createPlanAssessmentItemFixture(prisma, {
        planId: plan.planId,
        attributeId: attributeId!,
        measurementType: 'DIRECT',
        weight: 60,
        target: 75,
      });
      await createPlanAssessmentItemFixture(prisma, {
        planId: plan.planId,
        attributeId: attributeId!,
        measurementType: 'INDIRECT',
        weight: 40,
        target: 65,
      });
      await createPlanAssessmentItemFixture(prisma, {
        planId: plan.planId,
        attributeId: other!,
        measurementType: 'DIRECT',
        weight: 100,
        target: 80,
      });

      const goals = await reader.listBySemester(plan.semesterId);

      expect(goals).toHaveLength(2);
      expect(goals).toContainEqual({
        attributeId: attributeId!,
        weights: { direct: 60, indirect: 40 },
        target: 75,
      });
      expect(goals).toContainEqual({ attributeId: other!, weights: null, target: 80 });
    });

    it('ignores a plan assessment that is still a draft', async () => {
      const plan = await createPlanAssessmentFixture(prisma, { status: 'DRAFT' });
      await createPlanAssessmentItemFixture(prisma, {
        planId: plan.planId,
        attributeId: plan.attributeIds[0]!,
      });

      expect(await reader.listBySemester(plan.semesterId)).toEqual([]);
    });
  });

  describe('PrismaResultsSemesterReader', () => {
    const reader = new PrismaResultsSemesterReader(unitOfWork);

    it('returns the year and whether the direct measurement process is closed', async () => {
      const open = await createPlanAssessmentExecutionFixture(prisma, { status: 'IN_PROGRESS' });
      const closed = await createPlanAssessmentExecutionFixture(prisma, { status: 'CLOSED' });
      const openCode = (await prisma.semester.findUniqueOrThrow({ where: { id: open.semesterId } }))
        .code;
      const closedCode = (
        await prisma.semester.findUniqueOrThrow({ where: { id: closed.semesterId } })
      ).code;

      expect(await reader.findByCode(openCode)).toEqual({
        id: open.semesterId,
        code: openCode,
        year: Number.parseInt(openCode.slice(0, 4), 10),
        closed: false,
      });
      expect(await reader.findByCode(closedCode)).toMatchObject({ closed: true });
    });

    it('returns null for an unknown semester', async () => {
      expect(await reader.findByCode('1999-I')).toBeNull();
    });
  });
});
