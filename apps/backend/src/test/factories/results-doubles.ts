import { mock, type MockProxy } from 'vitest-mock-extended';
import type { AttributeResult } from '../../modules/results/domain/entities/attribute-result.js';
import type { AttributeGoalReader } from '../../modules/results/domain/ports/attribute-goal-reader.js';
import type { AttributeResultRepository } from '../../modules/results/domain/ports/attribute-result-repository.js';
import type { DirectAchievementReader } from '../../modules/results/domain/ports/direct-achievement-reader.js';
import type { IndirectAchievementReader } from '../../modules/results/domain/ports/indirect-achievement-reader.js';
import type { ResultsAttributeReader } from '../../modules/results/domain/ports/results-attribute-reader.js';
import type { ResultsParametersReader } from '../../modules/results/domain/ports/results-parameters-reader.js';
import type { ResultsPermissionChecker } from '../../modules/results/domain/ports/results-permission-checker.js';
import type {
  ResultsSemester,
  ResultsSemesterReader,
} from '../../modules/results/domain/ports/results-semester-reader.js';
import { InMemoryAuditLogger } from '../../shared/audit/in-memory-audit-logger.js';
import type { UnitOfWork } from '../../shared/unit-of-work/unit-of-work.js';
import { AttributeResultsCalculator } from '../../modules/results/application/attribute-results-calculator.js';

export const SEMESTER: ResultsSemester = { id: 'sem-1', code: '2026-I', year: 2026, closed: false };

export interface ResultsTestDoubles {
  readonly permissionChecker: MockProxy<ResultsPermissionChecker>;
  readonly semesterReader: MockProxy<ResultsSemesterReader>;
  readonly repository: MockProxy<AttributeResultRepository>;
  readonly attributeReader: MockProxy<ResultsAttributeReader>;
  readonly directReader: MockProxy<DirectAchievementReader>;
  readonly indirectReader: MockProxy<IndirectAchievementReader>;
  readonly goalReader: MockProxy<AttributeGoalReader>;
  readonly parametersReader: MockProxy<ResultsParametersReader>;
  readonly calculator: AttributeResultsCalculator;
  readonly unitOfWork: UnitOfWork;
  readonly auditLogger: InMemoryAuditLogger;
}

/** Puertos simulados con valores por defecto: AG con directa 80 %, indirecta 60 % y parámetros 70/30. */
export function createResultsTestDoubles(): ResultsTestDoubles {
  const permissionChecker = mock<ResultsPermissionChecker>();
  const semesterReader = mock<ResultsSemesterReader>();
  const repository = mock<AttributeResultRepository>();
  const attributeReader = mock<ResultsAttributeReader>();
  const directReader = mock<DirectAchievementReader>();
  const indirectReader = mock<IndirectAchievementReader>();
  const goalReader = mock<AttributeGoalReader>();
  const parametersReader = mock<ResultsParametersReader>();

  permissionChecker.assertAllowed.mockResolvedValue(undefined);
  semesterReader.findByCode.mockResolvedValue(SEMESTER);
  repository.lockSemester.mockResolvedValue(undefined);
  repository.findCurrentVersion.mockResolvedValue(0);
  repository.listCurrent.mockResolvedValue([]);
  repository.listHistory.mockResolvedValue([]);
  attributeReader.findById.mockResolvedValue({ id: 'ag-1', code: 'AG-C01', name: 'Atributo 1' });
  repository.insertVersion.mockImplementation(async (input) =>
    input.items.map((item, index) =>
      storedRow({
        id: `row-${input.version}-${index}`,
        attributeId: item.attributeId,
        version: input.version,
        directAchievement: item.directAchievement,
        indirectAchievement: item.indirectAchievement,
        combinedAchievement: item.combinedAchievement,
        target: item.target,
        meetsTarget: item.meetsTarget,
        incomplete: item.incomplete,
        parametersSnapshot: item.parametersSnapshot,
        calculatedBy: input.calculatedBy,
        calculatedAt: input.calculatedAt,
      }),
    ),
  );
  directReader.listBySemester.mockResolvedValue([
    {
      attributeId: 'ag-1',
      achieved: 80,
      evaluated: 100,
      thresholds: [14],
      measurementsConsidered: 2,
      pendingMeasurements: 0,
    },
  ]);
  indirectReader.listBySemester.mockResolvedValue([
    { attributeId: 'ag-1', achieved: 6, answered: 10, surveysConsidered: 1 },
  ]);
  goalReader.listBySemester.mockResolvedValue([]);
  parametersReader.resolveAll.mockResolvedValue({
    PESO_DIRECTA: 70,
    PESO_INDIRECTA: 30,
    META_AG: 70,
  });

  return {
    permissionChecker,
    semesterReader,
    repository,
    attributeReader,
    directReader,
    indirectReader,
    goalReader,
    parametersReader,
    calculator: new AttributeResultsCalculator({
      directReader,
      indirectReader,
      goalReader,
      parametersReader,
    }),
    unitOfWork: { run: (work) => work() },
    auditLogger: new InMemoryAuditLogger(),
  };
}

export function storedRow(overrides: Partial<AttributeResult> = {}): AttributeResult {
  return {
    id: 'row-1',
    semesterId: SEMESTER.id,
    attributeId: 'ag-1',
    attributeCode: 'AG-C01',
    attributeName: 'Atributo 1',
    version: 1,
    supersedesId: null,
    directAchievement: 80,
    indirectAchievement: 60,
    combinedAchievement: 74,
    target: 70,
    meetsTarget: true,
    incomplete: false,
    parametersSnapshot: {
      schemaVersion: 1,
      weights: { direct: 70, indirect: 30, source: 'PARAMETERS' },
      target: { value: 70, source: 'META_AG' },
      thresholds: [14],
      inputs: {
        directAchieved: 80,
        directEvaluated: 100,
        indirectAchieved: 6,
        indirectAnswered: 10,
      },
      measurementsConsidered: 2,
      surveysConsidered: 1,
      pendingMeasurements: 0,
    },
    calculatedBy: 'actor-0',
    calculatedAt: new Date('2026-12-01T10:00:00.000Z'),
    ...overrides,
  };
}
