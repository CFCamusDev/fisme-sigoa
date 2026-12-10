import { IMPROVEMENT_PLAN_ANNEX_MAX_EVIDENCES } from '@sigoa/shared';
import type { ImprovementAnnexSource } from '../ports/improvement-annex-reader.js';
import type { ImprovementActionStatus } from './improvement-action-transitions.js';

export interface Annex4RenderData {
  readonly scalars: Readonly<Record<string, string>>;
  readonly collections: Readonly<Record<string, readonly Readonly<Record<string, string>>[]>>;
}

export const ANNEX_4_ACTION_STATUS_LABELS: Readonly<Record<ImprovementActionStatus, string>> = {
  IDENTIFIED: 'Identificada',
  APPROVED: 'Aprobada',
  IN_PROGRESS: 'En ejecución',
  IMPLEMENTED: 'Implementada',
  EVALUATED: 'Evaluada',
};

export const ANNEX_4_IMPACT_PENDING_TEXT = 'Pendiente';
export const ANNEX_4_OBJECTIVE_MARK = 'X';

const dateFormatter = new Intl.DateTimeFormat('es-PE', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  timeZone: 'UTC',
});

/**
 * Datos de la plantilla FO-04 (RF-068, RN-041): una columna por OE de la versión vigente del
 * catálogo y, por acción, la marca `X` en cada OE vigente cuyo código comparte (el cruce es por
 * código porque la acción puede referir un OE de una versión anterior). Sin valores nulos.
 */
export function buildAnnex4RenderData(source: ImprovementAnnexSource): Annex4RenderData {
  const objectives = [...source.currentObjectives].sort((left, right) => left.order - right.order);
  const collections: Record<string, readonly Readonly<Record<string, string>>[]> = {
    objectives: objectives.map((objective) => ({ 'objectives.code': objective.code })),
    actions: source.actions.map((action) => ({
      'actions.code': action.code,
      'actions.name': action.name,
      'actions.description': action.description,
      'actions.evidence': action.evidences
        .slice(0, IMPROVEMENT_PLAN_ANNEX_MAX_EVIDENCES)
        .map((evidence) => `${evidence.description} (${evidence.url})`)
        .join('; '),
      'actions.attributes': action.attributeCodes.join(', '),
      'actions.deadline': dateFormatter.format(action.deadline),
      'actions.resources': action.resources,
      'actions.goals': action.goals,
      'actions.responsible': action.responsibleName,
      'actions.status': ANNEX_4_ACTION_STATUS_LABELS[action.status],
      'actions.impact': action.impact ?? ANNEX_4_IMPACT_PENDING_TEXT,
    })),
  };

  source.actions.forEach((action, index) => {
    const marked = new Set(action.objectiveCodes);
    collections[`actions[${index}].objectives`] = objectives.map((objective) => ({
      'actions.objectiveMark': marked.has(objective.code) ? ANNEX_4_OBJECTIVE_MARK : '',
    }));
  });

  return {
    scalars: { 'plan.semester': `${source.plan.year}-I y ${source.plan.year}-II` },
    collections,
  };
}
