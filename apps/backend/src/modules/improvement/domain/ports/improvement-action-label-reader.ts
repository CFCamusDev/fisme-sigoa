import type { ImprovementActionProps } from '../entities/improvement-action.js';

export interface ImprovementActionResolvedLabels {
  readonly responsible: {
    readonly id: string;
    readonly fullName: string;
    readonly degree: string;
  };
  readonly objectives: readonly {
    readonly id: string;
    readonly code: string;
    readonly statement: string;
  }[];
  readonly attributes: readonly {
    readonly id: string;
    readonly code: string;
    readonly name: string;
  }[];
  readonly source: {
    readonly type: 'ATTRIBUTE_RESULT' | 'MINUTES';
    readonly attributeResult: {
      readonly attributeCode: string;
      readonly attributeName: string;
      readonly semesterCode: string;
      readonly combinedAchievement: number;
      readonly target: number;
    } | null;
    readonly minutes: {
      readonly id: string;
      readonly sessionId: string;
      readonly number: string;
      readonly status: 'DRAFT' | 'IN_REVIEW' | 'SIGNED' | 'VOIDED';
      readonly replacedByNumber: string | null;
    } | null;
  };
}

/**
 * Resuelve los nombres, códigos y resumen de origen de una acción de mejora para su vista de
 * detalle sin acoplar el dominio a otros módulos (AGENTS §4.1).
 */
export interface ImprovementActionLabelReader {
  resolve(action: ImprovementActionProps): Promise<ImprovementActionResolvedLabels>;
}
