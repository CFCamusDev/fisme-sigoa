import type { ResolutionTypeValue } from '@sigoa/shared';

export const RESOLUTIONS_SCOPE_TEXT =
  'Resoluciones del Decano que aprueban los objetivos educacionales, los atributos del graduado y el plan de mejora.';

export const RESOLUTION_TYPE_LABELS: Record<ResolutionTypeValue, string> = {
  EDUCATIONAL_OBJECTIVE: 'Objetivos educacionales',
  GRADUATE_ATTRIBUTE: 'Atributos del graduado',
  IMPROVEMENT_PLAN: 'Plan de mejora',
};

/** Tipos de resolución que se pueden registrar (HU-048 + HU-065). */
export const REGISTERABLE_RESOLUTION_TYPES: readonly ResolutionTypeValue[] = [
  'EDUCATIONAL_OBJECTIVE',
  'GRADUATE_ATTRIBUTE',
  'IMPROVEMENT_PLAN',
];

export function formatResolutionType(type: ResolutionTypeValue): string {
  return RESOLUTION_TYPE_LABELS[type];
}

/** Etiqueta corta de una versión del catálogo (`V2`). */
export function formatVersionLabel(number: number): string {
  return `V${number}`;
}
