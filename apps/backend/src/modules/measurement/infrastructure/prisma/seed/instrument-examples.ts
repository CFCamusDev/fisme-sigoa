import type { InstrumentType } from '../../../domain/entities/instrument.js';
import type { InstrumentCriterionValidationInput } from '../../../domain/policies/instrument-scoring.js';

export interface InstrumentExampleDefinition {
  readonly exampleCode: string;
  readonly type: InstrumentType;
  readonly title: string;
  readonly criteria: readonly InstrumentCriterionValidationInput[];
}

function buildRubricTesis2Levels() {
  return [
    {
      label: 'Excelente',
      descriptor: 'Cumple sobresalientemente con todos los aspectos requeridos del criterio.',
      score: 4,
    },
    {
      label: 'Bueno',
      descriptor: 'Cumple adecuadamente con la mayoría de los aspectos del criterio.',
      score: 3,
    },
    {
      label: 'Regular',
      descriptor: 'Cumple parcialmente con los aspectos básicos del criterio.',
      score: 2,
    },
    {
      label: 'Deficiente',
      descriptor: 'Presenta omisiones importantes respecto al criterio esperado.',
      score: 1,
    },
    {
      label: 'No evidencia',
      descriptor: 'No presenta evidencia verificable para el criterio evaluado.',
      score: 0,
    },
  ] as const;
}

function buildRubricGptiLevels() {
  return [
    {
      label: 'Excelente',
      descriptor: 'Aplica las prácticas de gestión con rigor completo y trazabilidad.',
      score: 5,
    },
    {
      label: 'Bueno',
      descriptor: 'Aplica las prácticas de gestión de forma consistente con observaciones menores.',
      score: 4,
    },
    {
      label: 'Regular',
      descriptor: 'Aplica parcialmente las prácticas de gestión requeridas.',
      score: 3,
    },
    {
      label: 'Deficiente',
      descriptor: 'Presenta deficiencias significativas en la aplicación del criterio.',
      score: 2,
    },
  ] as const;
}

function buildBinaryLevels(yesScore: number) {
  return [
    { label: 'Sí', descriptor: '', score: yesScore },
    { label: 'No', descriptor: '', score: 0 },
  ] as const;
}

export const INSTRUMENT_EXAMPLES: readonly InstrumentExampleDefinition[] = [
  {
    exampleCode: 'INS-RUBRIC-TESIS2',
    type: 'RUBRIC',
    title: 'Rúbrica de evaluación de Tesis II',
    criteria: [
      {
        description: 'Formulación del problema, objetivos y justificación de la investigación.',
        levels: buildRubricTesis2Levels(),
      },
      {
        description: 'Marco teórico, antecedentes y sustento del estado del arte.',
        levels: buildRubricTesis2Levels(),
      },
      {
        description: 'Metodología, diseño de la solución e instrumentos de validación.',
        levels: buildRubricTesis2Levels(),
      },
      {
        description: 'Análisis de resultados, pruebas y discusión frente a los objetivos.',
        levels: buildRubricTesis2Levels(),
      },
      {
        description: 'Redacción académica, citas y calidad de la sustentación oral.',
        levels: buildRubricTesis2Levels(),
      },
    ],
  },
  {
    exampleCode: 'INS-OBS-TESIS2',
    type: 'OBSERVATION_GUIDE',
    title: 'Guía de observación de sustentación de Tesis II',
    criteria: [
      {
        description: 'Presenta el propósito y alcance del proyecto con claridad.',
        levels: buildBinaryLevels(0),
      },
      {
        description: 'Explica la arquitectura o diseño propuesto de forma ordenada.',
        levels: buildBinaryLevels(0),
      },
      {
        description: 'Demuestra el funcionamiento de la solución implementada.',
        levels: buildBinaryLevels(0),
      },
      {
        description: 'Sustenta los resultados con evidencia cuantitativa o cualitativa.',
        levels: buildBinaryLevels(0),
      },
      {
        description: 'Responde con precisión las preguntas técnicas del jurado.',
        levels: buildBinaryLevels(0),
      },
      {
        description: 'Relaciona las conclusiones con los objetivos planteados.',
        levels: buildBinaryLevels(0),
      },
      {
        description: 'Utiliza terminología propia de la ingeniería de sistemas.',
        levels: buildBinaryLevels(0),
      },
      {
        description: 'Gestiona adecuadamente el tiempo asignado para la exposición.',
        levels: buildBinaryLevels(0),
      },
      {
        description: 'Presenta material de apoyo legible y bien estructurado.',
        levels: buildBinaryLevels(0),
      },
      {
        description: 'Muestra dominio ético y profesional durante la defensa.',
        levels: buildBinaryLevels(0),
      },
    ],
  },
  {
    exampleCode: 'INS-CHECK-TESIS2',
    type: 'CHECKLIST',
    title: 'Lista de cotejo de informe final de Tesis II',
    criteria: [
      {
        description: 'Incluye carátula, índice y resumen conforme al formato oficial.',
        levels: buildBinaryLevels(2),
      },
      {
        description: 'Define el problema general y los problemas específicos de forma coherente.',
        levels: buildBinaryLevels(2),
      },
      {
        description: 'Formula la hipótesis o propuesta tecnológica y sus variables.',
        levels: buildBinaryLevels(2),
      },
      {
        description: 'Documenta el marco teórico con referencias actualizadas.',
        levels: buildBinaryLevels(2),
      },
      {
        description: 'Describe la metodología y las herramientas empleadas en el desarrollo.',
        levels: buildBinaryLevels(2),
      },
      {
        description: 'Presenta el diseño del sistema y las especificaciones técnicas.',
        levels: buildBinaryLevels(2),
      },
      {
        description: 'Adjunta evidencia de pruebas y validación de la solución.',
        levels: buildBinaryLevels(2),
      },
      {
        description: 'Expone resultados en tablas o gráficos debidamente interpretados.',
        levels: buildBinaryLevels(2),
      },
      {
        description: 'Redacta conclusiones y recomendaciones alineadas a los resultados.',
        levels: buildBinaryLevels(2),
      },
      {
        description: 'Aplica correctamente el estilo de citación y lista de referencias.',
        levels: buildBinaryLevels(2),
      },
    ],
  },
  {
    exampleCode: 'INS-RUBRIC-GPTI',
    type: 'RUBRIC',
    title: 'Rúbrica de Gestión de Proyectos TI',
    criteria: [
      {
        description: 'Definición del alcance, acta de constitución y estructura de desglose (EDT).',
        levels: buildRubricGptiLevels(),
      },
      {
        description: 'Planificación de cronograma, recursos, costos y riesgos del proyecto.',
        levels: buildRubricGptiLevels(),
      },
      {
        description: 'Seguimiento, control de cambios y aseguramiento de la calidad.',
        levels: buildRubricGptiLevels(),
      },
      {
        description: 'Cierre del proyecto, lecciones aprendidas y entrega de documentación.',
        levels: buildRubricGptiLevels(),
      },
    ],
  },
];
