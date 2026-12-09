import type { ImprovementActionSource } from '../entities/improvement-action.js';

/** Programa al que pertenece el origen de la acción; de él salen el código y las referencias válidas. */
export interface ImprovementSourceProgram {
  readonly programId: string;
  readonly programCode: string;
}

export interface ImprovementSourceReader {
  /** Programa del resultado de AG o del acta de origen; `null` si el origen no existe. */
  findProgram(source: ImprovementActionSource): Promise<ImprovementSourceProgram | null>;
}
