import { ANNEX_CATALOG } from '@sigoa/shared';
import type { GlossaryTerm } from './types';

const ANNEX_DEFINITIONS: Readonly<Record<number, string>> = {
  1: 'Calendario de actividades de cada ejecución, con responsables y fechas.',
  2: 'Registro de lo acordado en una sesión; una vez firmada no se modifica.',
  3: 'Relación de constituyentes que participan en la validación o la medición.',
  4: 'Acciones que el Comité define cuando un resultado no cumple la meta.',
  5: 'Cuestionario que responden los constituyentes para establecer los OE.',
  6: 'Cuestionario que responden los constituyentes para medir los OE.',
  7: 'Plan de medición directa: qué atributo se mide en qué curso y con qué indicadores.',
  8: 'Relaciona los cursos del plan de estudios con los AG a los que aportan.',
  9: 'Cuestionario que responden los constituyentes para establecer los AG.',
  10: 'Cuestionario que responden los constituyentes para medir los AG.',
  11: 'Resultado de calcular la medición de un curso: puntajes, logro y metas usadas.',
};

const ANNEX_TERMS: readonly GlossaryTerm[] = ANNEX_CATALOG.map((annex) => ({
  id: `annex-${annex.number}`,
  term: annex.name,
  definition: ANNEX_DEFINITIONS[annex.number] ?? '',
  aliases: [`Anexo ${annex.number}`, annex.code],
  group: 'Anexos' as const,
}));

const CONCEPTS: readonly GlossaryTerm[] = [
  {
    id: 'oe',
    term: 'Objetivo Educacional (OE)',
    definition:
      'Lo que se espera que logren los graduados pocos años después de egresar. El programa los establece, los mide cada año y los revisa cada tres.',
    aliases: ['OE', 'objetivos educacionales'],
    group: 'Conceptos',
  },
  {
    id: 'ag',
    term: 'Atributo del Graduado (AG)',
    definition:
      'Lo que cada estudiante debe saber y poder hacer al terminar el programa. Se mide en los cursos y con las encuestas.',
    aliases: ['AG', 'atributos del graduado'],
    group: 'Conceptos',
  },
  {
    id: 'indicator',
    term: 'Indicador',
    definition:
      'Descripción observable de un atributo. Los criterios de un instrumento se relacionan con los indicadores para calcular el logro.',
    aliases: ['indicadores'],
    group: 'Conceptos',
  },
  {
    id: 'stakeholders',
    term: 'Constituyentes',
    definition:
      'Personas externas o internas que opinan sobre los OE y AG: graduados, empleadores, Comité Consultivo, docentes y estudiantes.',
    aliases: ['constituyente', 'graduados', 'empleadores', 'Comité Consultivo'],
    group: 'Conceptos',
  },
  {
    id: 'committee',
    term: 'Comité de Calidad',
    definition:
      'Grupo que conduce los procesos de OE y AG. Su Presidente firma las actas y aprueba instrumentos y mediciones.',
    aliases: ['comité', 'presidente del comité'],
    group: 'Conceptos',
  },
  {
    id: 'direct-measurement',
    term: 'Medición directa',
    definition:
      'Se obtiene de la evaluación de los estudiantes en los cursos, con instrumentos aprobados por el Presidente.',
    aliases: ['directa'],
    group: 'Medición',
  },
  {
    id: 'indirect-measurement',
    term: 'Medición indirecta',
    definition: 'Se obtiene de las encuestas que responden los constituyentes sobre el atributo.',
    aliases: ['indirecta', 'encuesta de medición'],
    group: 'Medición',
  },
  {
    id: 'direct-achievement',
    term: 'Logro directo',
    definition: 'Resultado de un atributo calculado con las mediciones revisadas de los cursos.',
    aliases: ['directAchievement'],
    group: 'Medición',
  },
  {
    id: 'indirect-achievement',
    term: 'Logro indirecto',
    definition: 'Resultado de un atributo calculado con las respuestas de las encuestas.',
    aliases: ['indirectAchievement'],
    group: 'Medición',
  },
  {
    id: 'combined-achievement',
    term: 'Logro combinado',
    definition:
      'Une el logro directo y el indirecto con los pesos vigentes del semestre. Cada resultado guarda los valores que usó.',
    aliases: ['combinedAchievement'],
    group: 'Medición',
  },
  {
    id: 'goal',
    term: 'Meta',
    definition:
      'Nivel que el programa espera alcanzar en un atributo. Es un parámetro con vigencia: el sistema usa la meta vigente.',
    aliases: ['meta vigente', 'target'],
    group: 'Medición',
  },
  {
    id: 'threshold',
    term: 'Umbral de logrado',
    definition:
      'Valor a partir del cual un indicador o un criterio se considera logrado. Es un parámetro con vigencia.',
    aliases: ['umbral', 'achievementThreshold'],
    group: 'Medición',
  },
  {
    id: 'plan-assessment',
    term: 'Plan Assessment',
    definition:
      'Plan de medición directa del semestre: define qué atributos se miden en qué cursos. Corresponde al Anexo 7.',
    aliases: ['plan de medición', 'Anexo 7'],
    group: 'Documentos',
  },
  {
    id: 'minutes',
    term: 'Acta',
    definition:
      'Registro de una sesión. Nace en Borrador, pasa a En revisión y se firma con el PDF escaneado; Firmada no se modifica.',
    aliases: ['actas', 'minutes'],
    group: 'Documentos',
  },
  {
    id: 'instrument',
    term: 'Instrumento',
    definition:
      'Rúbrica, lista de cotejo o guía de observación con la que el docente evalúa. Debe estar Aprobado antes de registrar la medición.',
    aliases: ['rúbrica', 'lista de cotejo', 'guía de observación'],
    group: 'Documentos',
  },
  {
    id: 'measurement',
    term: 'Medición',
    definition:
      'Registro de los puntajes de los estudiantes de un curso. El docente la envía y el Presidente la revisa o la devuelve.',
    aliases: ['mediciones', 'medición del curso'],
    group: 'Documentos',
  },
  {
    id: 'improvement-action',
    term: 'Acción de mejora',
    definition:
      'Medida que el Comité define cuando un atributo no cumple la meta. Tiene responsable, seguimiento e informe.',
    aliases: ['acciones de mejora', 'acción'],
    group: 'Documentos',
  },
  {
    id: 'improvement-plan',
    term: 'Plan de mejora',
    definition:
      'Agrupa las acciones de mejora del año. Se aprueba con una resolución firmada y pasa a Cerrado cuando todas sus acciones quedan evaluadas.',
    aliases: ['plan', 'plan anual'],
    group: 'Documentos',
  },
  ...ANNEX_TERMS,
  {
    id: 'status-planned',
    term: 'Planificado',
    definition: 'La ejecución del proceso está creada, con su cronograma, pero aún no empieza.',
    aliases: ['estado de la ejecución'],
    group: 'Estados',
  },
  {
    id: 'status-in-progress',
    term: 'En ejecución',
    definition: 'Las actividades del cronograma se están realizando.',
    aliases: ['estado de la ejecución'],
    group: 'Estados',
  },
  {
    id: 'status-consolidating',
    term: 'En consolidación',
    definition: 'Se reúnen y analizan los aportes antes de proponer la versión final.',
    aliases: ['estado de la ejecución'],
    group: 'Estados',
  },
  {
    id: 'status-pending-approval',
    term: 'En aprobación',
    definition: 'La ejecución espera la aprobación del Presidente para cerrarse.',
    aliases: ['estado de la ejecución'],
    group: 'Estados',
  },
  {
    id: 'status-closed',
    term: 'Cerrado',
    definition: 'La ejecución terminó y todo lo que contiene queda congelado.',
    aliases: ['estado de la ejecución'],
    group: 'Estados',
  },
  {
    id: 'status-voided',
    term: 'Anulado',
    definition: 'La ejecución se dejó sin efecto y conserva el motivo de la anulación.',
    aliases: ['estado de la ejecución'],
    group: 'Estados',
  },
];

export const GLOSSARY: readonly GlossaryTerm[] = CONCEPTS;
