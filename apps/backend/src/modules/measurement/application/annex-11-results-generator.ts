import type { Annex11ResponseDto } from '@sigoa/shared';
import type { AuditLogger } from '../../../shared/audit/audit-logger.js';
import type { CourseMeasurement } from '../domain/entities/course-measurement.js';
import {
  InstrumentCourseOfferingNotFoundError,
  InstrumentNotFoundError,
} from '../domain/errors/instrument-errors.js';
import { MeasurementSnapshotMissingError } from '../domain/errors/measurement-errors.js';
import {
  calculateAnnex11Results,
  type Annex11StudentInput,
} from '../domain/policies/annex-11-results.js';
import { calculateIndicatorResults } from '../domain/policies/measurement-scoring.js';
import type { Annex11SourceReader } from '../domain/ports/annex-11-source-reader.js';
import type { CriterionLevelRepository } from '../domain/ports/criterion-level-repository.js';
import type { CriterionScoreRepository } from '../domain/ports/criterion-score-repository.js';
import type { IndicatorCriterionRepository } from '../domain/ports/indicator-criterion-repository.js';
import type { IndicatorRepository } from '../domain/ports/indicator-repository.js';
import type { IndicatorResultRepository } from '../domain/ports/indicator-result-repository.js';
import type { InstrumentCourseReader } from '../domain/ports/instrument-course-reader.js';
import type { InstrumentCriterionRepository } from '../domain/ports/instrument-criterion-repository.js';
import type { InstrumentRepository } from '../domain/ports/instrument-repository.js';
import type { MeasurementRosterReader } from '../domain/ports/measurement-roster-reader.js';
import type { StudentRecordRepository } from '../domain/ports/student-record-repository.js';
import { buildAnnex11Dto } from './annex-11-dto.js';

export interface Annex11ResultsGeneratorDependencies {
  readonly courseReader: InstrumentCourseReader;
  readonly instrumentRepository: InstrumentRepository;
  readonly studentRecordRepository: StudentRecordRepository;
  readonly criterionScoreRepository: CriterionScoreRepository;
  readonly criterionRepository: InstrumentCriterionRepository;
  readonly levelRepository: CriterionLevelRepository;
  readonly indicatorRepository: IndicatorRepository;
  readonly indicatorCriterionRepository: IndicatorCriterionRepository;
  readonly indicatorResultRepository: IndicatorResultRepository;
  readonly rosterReader: MeasurementRosterReader;
  readonly sourceReader: Annex11SourceReader;
  readonly auditLogger: AuditLogger;
}

export interface GenerateForReviewedInput {
  /** Medición ya bloqueada y en estado Revisada, con su snapshot de parámetros. */
  readonly measurement: CourseMeasurement;
  readonly actorId: string;
  readonly ip?: string;
}

/**
 * Calcula los resultados por indicador del Anexo 11 con el snapshot de la revisión (RS-054) y los
 * persiste una sola vez, de forma idempotente, auditándolos en la transacción en curso (RS-020).
 * No comprueba permisos: lo invocan los casos de uso que ya los verificaron y bloquearon la
 * medición (revisar y generar el Anexo 11), dentro de su unidad de trabajo.
 */
export class Annex11ResultsGenerator {
  constructor(private readonly deps: Annex11ResultsGeneratorDependencies) {}

  async generateForReviewed(input: GenerateForReviewedInput): Promise<Annex11ResponseDto> {
    const { measurement } = input;
    const command = { actorId: input.actorId, ip: input.ip };
    const snapshot = measurement.parametersUsed;
    const threshold = snapshot?.['UMBRAL_LOGRADO'];
    if (threshold === undefined) {
      throw new MeasurementSnapshotMissingError(measurement.id, 'UMBRAL_LOGRADO');
    }

    const offering = await this.deps.courseReader.findCourseOffering(measurement.courseOfferingId);
    if (!offering) {
      throw new InstrumentCourseOfferingNotFoundError(measurement.courseOfferingId);
    }
    const instrument = await this.deps.instrumentRepository.findById(measurement.instrumentId);
    if (!instrument) {
      throw new InstrumentNotFoundError(measurement.instrumentId);
    }

    const [records, criteria, levels, indicators, links, courseSource] = await Promise.all([
      this.deps.studentRecordRepository.listByMeasurement(measurement.id),
      this.deps.criterionRepository.listByInstrument(instrument.id),
      this.deps.levelRepository.listByInstrument(instrument.id),
      this.deps.indicatorRepository.listByInstrument(instrument.id),
      this.deps.indicatorCriterionRepository.listByInstrument(instrument.id),
      this.deps.sourceReader.findCourseSource(offering.id),
    ]);
    if (!courseSource) {
      throw new InstrumentCourseOfferingNotFoundError(offering.id);
    }

    const [summaries, allScores] = await Promise.all([
      this.deps.rosterReader.listStudentSummaries(records.map((record) => record.studentId)),
      this.deps.criterionScoreRepository.listByRecords(records.map((record) => record.id)),
    ]);
    const summaryById = new Map(summaries.map((student) => [student.id, student]));

    const attributeIds = [...new Set(indicators.map((indicator) => indicator.attributeId))];
    const attributeNames = (
      await Promise.all(
        attributeIds.map((attributeId) => this.deps.sourceReader.findAttributeName(attributeId)),
      )
    ).filter((name): name is string => name !== null);

    const goal = await this.resolveGoal({
      measurementId: measurement.id,
      semesterId: offering.semesterId,
      firstAttributeId: attributeIds[0] ?? null,
      snapshotGoal: snapshot?.['META_AG'],
    });

    const levelsByCriterionId = new Map<string, { score: number }[]>();
    for (const level of levels) {
      const list = levelsByCriterionId.get(level.criterionId) ?? [];
      list.push({ score: level.score });
      levelsByCriterionId.set(level.criterionId, list);
    }
    const criterionIdsByIndicatorId = new Map<string, string[]>();
    for (const link of links) {
      const list = criterionIdsByIndicatorId.get(link.indicatorId) ?? [];
      list.push(link.criterionId);
      criterionIdsByIndicatorId.set(link.indicatorId, list);
    }
    const scoresByRecordId = new Map<string, Map<string, number>>();
    for (const score of allScores) {
      const map = scoresByRecordId.get(score.recordId) ?? new Map<string, number>();
      map.set(score.criterionId, score.score);
      scoresByRecordId.set(score.recordId, map);
    }

    const indicatorInputs = indicators.map((indicator) => ({
      indicatorId: indicator.id,
      code: indicator.code,
      attributeId: indicator.attributeId,
      calculationMode: indicator.calculationMode,
      criterionIds: criterionIdsByIndicatorId.get(indicator.id) ?? [],
    }));
    const criterionInputs = criteria.map((criterion) => ({
      id: criterion.id,
      levels: levelsByCriterionId.get(criterion.id) ?? [],
    }));

    const students = records
      .map((record) => {
        const summary = summaryById.get(record.studentId);
        const results =
          record.status === 'EVALUATED'
            ? calculateIndicatorResults({
                indicators: indicatorInputs,
                criteria: criterionInputs,
                scoresByCriterionId: scoresByRecordId.get(record.id) ?? new Map<string, number>(),
                threshold,
              })
            : [];
        return {
          record,
          code: summary?.code ?? '',
          fullName: summary?.fullName ?? '',
          results,
        };
      })
      .sort(
        (a, b) => a.fullName.localeCompare(b.fullName, 'es') || a.code.localeCompare(b.code, 'es'),
      );

    const studentInputs: Annex11StudentInput[] = students.map((student) => ({
      studentId: student.record.studentId,
      status: student.record.status,
      indicators: student.results.map((result) => ({
        indicatorId: result.indicatorId,
        achieved: result.achieved,
      })),
    }));

    const computed = calculateAnnex11Results({
      indicators: indicators.map((indicator) => ({
        indicatorId: indicator.id,
        code: indicator.code,
      })),
      students: studentInputs,
      threshold,
      target: goal.value,
    });

    const persisted = await this.persistResults({
      measurementId: measurement.id,
      computed,
      actorId: command.actorId,
      ip: command.ip,
    });

    const first = persisted[0];
    const general: Annex11ResponseDto['general'] = {
      attributeName: attributeNames.length > 0 ? attributeNames.join(' / ') : null,
      courseName: courseSource.courseName,
      cycleAndCurriculum: `Ciclo ${courseSource.cycle} · Currículo ${courseSource.curriculumNumber}`,
      evidence: instrument.title,
      teacherName: courseSource.teacherName,
      semesterCode: offering.semesterCode,
    };

    return buildAnnex11Dto({
      measurement,
      general,
      threshold: first?.threshold ?? threshold,
      goal: first?.target ?? goal.value,
      indicators: indicators.map((indicator) => ({
        indicatorId: indicator.id,
        code: indicator.code,
      })),
      results: persisted,
      students,
    });
  }

  private async resolveGoal(input: {
    measurementId: string;
    semesterId: string;
    firstAttributeId: string | null;
    snapshotGoal: number | undefined;
  }): Promise<{ value: number }> {
    if (input.firstAttributeId) {
      const planTarget = await this.deps.sourceReader.findApprovedDirectTarget({
        semesterId: input.semesterId,
        attributeId: input.firstAttributeId,
      });
      if (planTarget !== null) {
        return { value: planTarget };
      }
    }
    if (input.snapshotGoal === undefined) {
      throw new MeasurementSnapshotMissingError(input.measurementId, 'META_AG');
    }
    return { value: Math.round(input.snapshotGoal) };
  }

  private async persistResults(input: {
    measurementId: string;
    computed: ReturnType<typeof calculateAnnex11Results>;
    actorId: string;
    ip?: string;
  }) {
    const existing = await this.deps.indicatorResultRepository.listByMeasurement(
      input.measurementId,
    );
    const existingIds = new Set(existing.map((result) => result.indicatorId));
    const missing = input.computed.filter((result) => !existingIds.has(result.indicatorId));
    if (missing.length === 0) {
      return existing;
    }

    const inserted = await this.deps.indicatorResultRepository.insertMany(
      input.measurementId,
      missing.map((result) => ({
        indicatorId: result.indicatorId,
        achievedCount: result.achievedCount,
        notAchievedCount: result.notAchievedCount,
        evaluatedCount: result.evaluatedCount,
        percentage: result.percentage,
        threshold: result.threshold,
        target: result.target,
      })),
    );

    if (inserted.length > 0) {
      await this.deps.auditLogger.log({
        action: 'CREATE',
        entity: 'IndicatorResult',
        entityId: input.measurementId,
        actor: input.actorId,
        ip: input.ip ?? undefined,
        before: null,
        after: {
          measurementId: input.measurementId,
          indicators: missing.map((result) => ({
            code: result.code,
            achievedCount: result.achievedCount,
            notAchievedCount: result.notAchievedCount,
            evaluatedCount: result.evaluatedCount,
            percentage: result.percentage,
          })),
          threshold: missing[0]?.threshold ?? null,
          target: missing[0]?.target ?? null,
        },
      });
    }

    return this.deps.indicatorResultRepository.listByMeasurement(input.measurementId);
  }
}
