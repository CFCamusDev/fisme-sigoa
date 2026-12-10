import type { ImprovementActionStatus } from '../policies/improvement-action-transitions.js';

export interface ImprovementAnnexEvidence {
  readonly description: string;
  readonly url: string;
}

export interface ImprovementAnnexAction {
  readonly code: string;
  readonly name: string;
  readonly description: string;
  readonly attributeCodes: readonly string[];
  readonly objectiveCodes: readonly string[];
  readonly deadline: Date;
  readonly resources: string;
  readonly goals: string;
  readonly responsibleName: string;
  readonly status: ImprovementActionStatus;
  /** Enlaces del informe y de los seguimientos, ya en orden de aparición. */
  readonly evidences: readonly ImprovementAnnexEvidence[];
  /** Evaluación del impacto del Comité; nula mientras no se registra. */
  readonly impact: string | null;
}

export interface ImprovementAnnexObjective {
  readonly code: string;
  readonly order: number;
}

export interface ImprovementAnnexSource {
  readonly plan: { readonly id: string; readonly year: number };
  readonly actions: readonly ImprovementAnnexAction[];
  /** OE de la versión CURRENT del catálogo del programa (RN-041). */
  readonly currentObjectives: readonly ImprovementAnnexObjective[];
  /** Número de la versión vigente; nulo si el programa no tiene catálogo vigente. */
  readonly catalogVersionNumber: number | null;
}

export interface ImprovementAnnexReader {
  /** Lee el plan, sus acciones y los OE vigentes; `null` si el plan no existe. */
  read(planId: string): Promise<ImprovementAnnexSource | null>;
}
