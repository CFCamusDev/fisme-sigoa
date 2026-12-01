import { describe, expect, it } from 'vitest';
import { SurveyCatalogWithoutItemsError } from '../errors/survey-catalog-without-items-error.js';
import { SurveyWithoutProcessesError } from '../errors/survey-without-processes-error.js';
import { generateSurveyStructure } from './survey-generator.js';

describe('generateSurveyStructure (T-034-23, CA1)', () => {
  const respondentQuestions = [
    { type: 'RESPONDENT_NAME' as const, text: 'Nombres y apellidos', required: true },
    { type: 'DECLARATION' as const, text: 'Declaración', required: true },
  ];
  const openQuestions = [{ type: 'OPEN' as const, text: 'Pregunta abierta 1', required: false }];

  it('builds the respondent, process and open sections in that order', () => {
    const result = generateSurveyStructure({
      executions: [
        {
          id: 'exec-oe',
          name: 'Medición OE 2026',
          type: 'P612',
          catalogVersionId: 'cat-1',
          templateVersionId: 'tpl-1',
          defaultScaleId: 'scale-ev',
          items: [{ id: 'oe-1', code: 'OEP1', statement: 'Enunciado OE 1' }],
        },
      ],
      respondentQuestions,
      openQuestions,
    });

    expect(result.sections.map((section) => section.kind)).toEqual([
      'RESPONDENT',
      'PROCESS',
      'OPEN',
    ]);
    expect(result.sections.map((section) => section.order)).toEqual([1, 2, 3]);
  });

  it('builds one section per process with one question per catalog item', () => {
    const result = generateSurveyStructure({
      executions: [
        {
          id: 'exec-rev',
          name: 'Revisión OE 2026',
          type: 'P613',
          catalogVersionId: 'cat-1',
          templateVersionId: 'tpl-a5',
          defaultScaleId: 'scale-num',
          items: [
            { id: 'oe-1', code: 'OEP1', statement: 'Objetivo 1' },
            { id: 'oe-2', code: 'OEP2', statement: 'Objetivo 2' },
          ],
        },
        {
          id: 'exec-ag',
          name: 'Medición AG 2026',
          type: 'P623',
          catalogVersionId: 'cat-2',
          templateVersionId: 'tpl-a10',
          defaultScaleId: 'scale-ev',
          items: [{ id: 'ag-1', code: 'AG-C01', statement: 'Atributo 1' }],
        },
      ],
      respondentQuestions,
      openQuestions,
    });

    const processSections = result.sections.filter((section) => section.kind === 'PROCESS');
    expect(processSections).toHaveLength(2);
    expect(processSections[0]?.questions).toHaveLength(2);
    expect(processSections[0]?.questions[0]?.type).toBe('OE');
    expect(processSections[1]?.questions).toHaveLength(1);
    expect(processSections[1]?.questions[0]?.type).toBe('AG');
  });

  it('uses the objective statement as the default question text and keeps the catalog item reference', () => {
    const result = generateSurveyStructure({
      executions: [
        {
          id: 'exec-1',
          name: 'Validación OE',
          type: 'P611',
          catalogVersionId: 'cat-1',
          templateVersionId: 'tpl-1',
          defaultScaleId: 'scale-1',
          items: [{ id: 'oe-99', code: 'OEP1', statement: 'Enunciado oficial OEP1' }],
        },
      ],
      respondentQuestions,
      openQuestions,
    });

    const question = result.sections[1]?.questions[0];
    expect(question?.text).toBe('Enunciado oficial OEP1');
    expect(question?.educationalObjectiveId).toBe('oe-99');
    expect(question?.graduateAttributeId).toBeNull();
    expect(question?.required).toBe(true);
  });

  it('assigns the default scale of each process type and leaves the question without scale when it does not exist', () => {
    const result = generateSurveyStructure({
      executions: [
        {
          id: 'exec-with-scale',
          name: 'Validación OE',
          type: 'P611',
          catalogVersionId: 'cat-1',
          templateVersionId: 'tpl-1',
          defaultScaleId: 'scale-likert',
          items: [{ id: 'oe-1', code: 'OEP1', statement: 'Objetivo 1' }],
        },
        {
          id: 'exec-without-scale',
          name: 'Medición AG',
          type: 'P623',
          catalogVersionId: 'cat-1',
          templateVersionId: 'tpl-2',
          defaultScaleId: null,
          items: [{ id: 'ag-1', code: 'AG-C01', statement: 'Atributo 1' }],
        },
      ],
      respondentQuestions,
      openQuestions,
    });

    expect(result.sections[1]?.questions[0]?.scaleId).toBe('scale-likert');
    expect(result.sections[2]?.questions[0]?.scaleId).toBeNull();
  });

  it('orders sections by process type and then by name', () => {
    const result = generateSurveyStructure({
      executions: [
        {
          id: 'exec-p623',
          name: 'Medición AG',
          type: 'P623',
          catalogVersionId: 'cat-1',
          templateVersionId: 'tpl-3',
          defaultScaleId: null,
          items: [{ id: 'ag-1', code: 'AG-C01', statement: 'AG 1' }],
        },
        {
          id: 'exec-p611-b',
          name: 'Validación B',
          type: 'P611',
          catalogVersionId: 'cat-1',
          templateVersionId: 'tpl-1',
          defaultScaleId: null,
          items: [{ id: 'oe-1', code: 'OEP1', statement: 'OE 1' }],
        },
        {
          id: 'exec-p611-a',
          name: 'Validación A',
          type: 'P611',
          catalogVersionId: 'cat-1',
          templateVersionId: 'tpl-1',
          defaultScaleId: null,
          items: [{ id: 'oe-1', code: 'OEP1', statement: 'OE 1' }],
        },
      ],
      respondentQuestions,
      openQuestions,
    });

    const processTitles = result.sections
      .filter((section) => section.kind === 'PROCESS')
      .map((section) => section.title);
    expect(processTitles).toEqual(['Validación A', 'Validación B', 'Medición AG']);
  });

  it('fails when a process has no catalog items', () => {
    expect(() =>
      generateSurveyStructure({
        executions: [
          {
            id: 'exec-empty',
            name: 'Revisión OE vacía',
            type: 'P613',
            catalogVersionId: 'cat-1',
            templateVersionId: 'tpl-1',
            defaultScaleId: null,
            items: [],
          },
        ],
      }),
    ).toThrow(SurveyCatalogWithoutItemsError);
  });

  it('fails when no execution has a survey', () => {
    expect(() =>
      generateSurveyStructure({
        executions: [
          {
            id: 'exec-direct',
            name: 'Medición directa AG',
            type: 'P622',
            catalogVersionId: 'cat-1',
            templateVersionId: 'tpl-1',
            defaultScaleId: null,
            items: [{ id: 'ag-1', code: 'AG-C01', statement: 'AG 1' }],
          },
        ],
      }),
    ).toThrow(SurveyWithoutProcessesError);
  });

  it('skips processes without survey', () => {
    const result = generateSurveyStructure({
      executions: [
        {
          id: 'exec-direct',
          name: 'Medición directa AG',
          type: 'P622',
          catalogVersionId: 'cat-1',
          templateVersionId: 'tpl-0',
          defaultScaleId: null,
          items: [{ id: 'ag-1', code: 'AG-C01', statement: 'AG 1' }],
        },
        {
          id: 'exec-indirect',
          name: 'Medición indirecta AG',
          type: 'P623',
          catalogVersionId: 'cat-1',
          templateVersionId: 'tpl-1',
          defaultScaleId: 'scale-ev',
          items: [{ id: 'ag-1', code: 'AG-C01', statement: 'AG 1' }],
        },
      ],
      respondentQuestions,
      openQuestions,
    });

    const processSections = result.sections.filter((section) => section.kind === 'PROCESS');
    expect(processSections).toHaveLength(1);
    expect(processSections[0]?.processExecutionId).toBe('exec-indirect');
  });
});
