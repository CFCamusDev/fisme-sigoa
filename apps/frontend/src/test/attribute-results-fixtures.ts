import type {
  AttributeBelowTargetDto,
  AttributeHistoryPointDto,
  AttributeHistoryResponseDto,
  AttributeResultsResponseDto,
  AttributesBelowTargetResponseDto,
} from '@sigoa/shared';

export function buildResultsResponse(
  overrides: Partial<AttributeResultsResponseDto> = {},
): AttributeResultsResponseDto {
  return {
    semesterCode: '2026-I',
    version: 1,
    closed: false,
    calculatedAt: '2026-12-08T15:30:00.000Z',
    calculatedBy: 'user-1',
    results: [
      {
        attributeId: 'ag-1',
        attributeCode: 'AG-C01',
        attributeName: 'Análisis de problemas',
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
      },
    ],
    ...overrides,
  };
}

export function buildBelowTargetResponse(
  overrides: Partial<AttributesBelowTargetResponseDto> = {},
): AttributesBelowTargetResponseDto {
  return {
    semesterCode: '2026-I',
    version: 1,
    closed: false,
    items: [],
    ...overrides,
  };
}

export function buildBelowTargetItem(
  overrides: Partial<AttributeBelowTargetDto> = {},
): AttributeBelowTargetDto {
  return {
    attributeResultId: 'result-1',
    attributeId: 'ag-1',
    attributeCode: 'AG-C01',
    attributeName: 'Análisis de problemas',
    combinedAchievement: 65,
    target: 70,
    shortfall: 5,
    incomplete: false,
    ...overrides,
  };
}

export function buildHistoryPoint(
  overrides: Partial<AttributeHistoryPointDto> = {},
): AttributeHistoryPointDto {
  return {
    semesterCode: '2026-I',
    version: 1,
    directAchievement: 80,
    indirectAchievement: 60,
    combinedAchievement: 74,
    target: 70,
    meetsTarget: true,
    incomplete: false,
    ...overrides,
  };
}

export function buildHistoryResponse(
  overrides: Partial<AttributeHistoryResponseDto> = {},
): AttributeHistoryResponseDto {
  return {
    attributeId: 'ag-1',
    attributeCode: 'AG-C01',
    attributeName: 'Análisis de problemas',
    points: [
      buildHistoryPoint({
        semesterCode: '2025-II',
        combinedAchievement: 65,
        target: 70,
        meetsTarget: false,
      }),
      buildHistoryPoint({ semesterCode: '2026-I', combinedAchievement: 74, target: 75 }),
    ],
    ...overrides,
  };
}
