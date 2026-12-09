import type { AttributeResultSnapshot } from '../domain/entities/attribute-result.js';
import { ResultsParameterMissingError } from '../domain/errors/results-errors.js';
import { calculateAttributeAchievement } from '../domain/policies/attribute-achievement.js';
import type { NewAttributeResult } from '../domain/ports/attribute-result-repository.js';
import type { AttributeGoalReader } from '../domain/ports/attribute-goal-reader.js';
import type { DirectAchievementReader } from '../domain/ports/direct-achievement-reader.js';
import type { IndirectAchievementReader } from '../domain/ports/indirect-achievement-reader.js';
import type { ResultsParametersReader } from '../domain/ports/results-parameters-reader.js';
import type { ResultsSemester } from '../domain/ports/results-semester-reader.js';

export interface AttributeResultsCalculatorDependencies {
  readonly directReader: DirectAchievementReader;
  readonly indirectReader: IndirectAchievementReader;
  readonly goalReader: AttributeGoalReader;
  readonly parametersReader: ResultsParametersReader;
}

function requireParameter(
  parameters: Readonly<Record<string, number>>,
  key: string,
  semesterCode: string,
): number {
  const value = parameters[key];
  if (value === undefined) {
    throw new ResultsParameterMissingError(key, semesterCode);
  }
  return value;
}

/**
 * Calcula los resultados por AG de un semestre a partir de las fuentes y los parámetros vigentes
 * (RS-060, RS-061, RN-086). Lo comparten el primer cálculo y el recálculo (DRY). Un AG sin
 * ninguna medición no genera resultado.
 */
export interface AttributeResultsCalculation {
  readonly items: readonly NewAttributeResult[];
  /** Máximo por AG de las mediciones Revisadas aún sin Anexo 11 generado. */
  readonly pendingMeasurements: number;
}

export class AttributeResultsCalculator {
  constructor(private readonly deps: AttributeResultsCalculatorDependencies) {}

  async calculate(semester: ResultsSemester): Promise<AttributeResultsCalculation> {
    const [direct, indirect, goals, parameters] = await Promise.all([
      this.deps.directReader.listBySemester(semester.id),
      this.deps.indirectReader.listBySemester({ semesterId: semester.id, year: semester.year }),
      this.deps.goalReader.listBySemester(semester.id),
      this.deps.parametersReader.resolveAll(semester.code),
    ]);

    const directByAttribute = new Map(direct.map((source) => [source.attributeId, source]));
    const indirectByAttribute = new Map(indirect.map((source) => [source.attributeId, source]));
    const goalByAttribute = new Map(goals.map((goal) => [goal.attributeId, goal]));
    const attributeIds = new Set([...directByAttribute.keys(), ...indirectByAttribute.keys()]);

    const items: NewAttributeResult[] = [];
    for (const attributeId of attributeIds) {
      const directSource = directByAttribute.get(attributeId) ?? null;
      const indirectSource = indirectByAttribute.get(attributeId) ?? null;
      const goal = goalByAttribute.get(attributeId) ?? null;

      const weights = goal?.weights
        ? { ...goal.weights, source: 'PLAN_ASSESSMENT' as const }
        : {
            direct: requireParameter(parameters, 'PESO_DIRECTA', semester.code),
            indirect: requireParameter(parameters, 'PESO_INDIRECTA', semester.code),
            source: 'PARAMETERS' as const,
          };
      const target =
        goal?.target !== null && goal?.target !== undefined
          ? { value: goal.target, source: 'PLAN_ASSESSMENT' as const }
          : {
              value: Math.round(requireParameter(parameters, 'META_AG', semester.code)),
              source: 'META_AG' as const,
            };

      const achievement = calculateAttributeAchievement({
        direct: directSource
          ? { achieved: directSource.achieved, evaluated: directSource.evaluated }
          : null,
        indirect: indirectSource
          ? { achieved: indirectSource.achieved, answered: indirectSource.answered }
          : null,
        weights,
        target: target.value,
      });
      if (!achievement) {
        continue;
      }

      const snapshot: AttributeResultSnapshot = {
        schemaVersion: 1,
        weights: { direct: weights.direct, indirect: weights.indirect, source: weights.source },
        target,
        thresholds: directSource?.thresholds ?? [],
        inputs: {
          directAchieved: directSource?.achieved ?? 0,
          directEvaluated: directSource?.evaluated ?? 0,
          indirectAchieved: indirectSource?.achieved ?? 0,
          indirectAnswered: indirectSource?.answered ?? 0,
        },
        measurementsConsidered: directSource?.measurementsConsidered ?? 0,
        surveysConsidered: indirectSource?.surveysConsidered ?? 0,
        pendingMeasurements: directSource?.pendingMeasurements ?? 0,
      };

      items.push({
        attributeId,
        directAchievement: achievement.direct,
        indirectAchievement: achievement.indirect,
        combinedAchievement: achievement.combined,
        target: achievement.target,
        meetsTarget: achievement.meetsTarget,
        incomplete: achievement.incomplete,
        parametersSnapshot: snapshot,
      });
    }
    const pendingMeasurements = Math.max(0, ...direct.map((source) => source.pendingMeasurements));
    return { items, pendingMeasurements };
  }
}
