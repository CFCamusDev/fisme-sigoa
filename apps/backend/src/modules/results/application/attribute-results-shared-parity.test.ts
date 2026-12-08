import { attributeResultsResponseSchema, type AttributeResultsResponseDto } from '@sigoa/shared';
import { describe, expect, it } from 'vitest';
import type { AttributeResultsDto } from './attribute-results-dto.js';

/** El dominio no importa `@sigoa/shared`; esta prueba evita que el DTO y el contrato diverjan. */
describe('attribute results dto and @sigoa/shared agree (T-061-08)', () => {
  const dto: AttributeResultsDto = {
    semesterCode: '2026-I',
    version: 2,
    closed: false,
    calculatedAt: '2026-12-08T10:00:00.000Z',
    calculatedBy: 'actor-1',
    results: [
      {
        attributeId: 'ag-1',
        attributeCode: 'AG-C01',
        attributeName: 'Atributo 1',
        directAchievement: 80,
        indirectAchievement: null,
        combinedAchievement: 80,
        target: 70,
        meetsTarget: true,
        incomplete: true,
        parametersSnapshot: {
          schemaVersion: 1,
          weights: { direct: 70, indirect: 30, source: 'PARAMETERS' },
          target: { value: 70, source: 'META_AG' },
          thresholds: [14],
          inputs: {
            directAchieved: 80,
            directEvaluated: 100,
            indirectAchieved: 0,
            indirectAnswered: 0,
          },
          measurementsConsidered: 1,
          surveysConsidered: 0,
          pendingMeasurements: 0,
        },
      },
    ],
  };

  it('parses a real calculation dto', () => {
    expect(attributeResultsResponseSchema.parse(dto)).toEqual(dto);
  });

  it('keeps both types mutually assignable', () => {
    const fromSchema: AttributeResultsResponseDto = attributeResultsResponseSchema.parse(dto);
    const backToDto: AttributeResultsDto = fromSchema;

    expect(backToDto.results[0]?.attributeCode).toBe('AG-C01');
  });
});
