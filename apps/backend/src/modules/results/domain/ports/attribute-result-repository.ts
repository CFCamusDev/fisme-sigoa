import type { AttributeHistoryEntry } from '../entities/attribute-history.js';
import type { AttributeResult, AttributeResultSnapshot } from '../entities/attribute-result.js';

export interface NewAttributeResult {
  readonly attributeId: string;
  readonly directAchievement: number | null;
  readonly indirectAchievement: number | null;
  readonly combinedAchievement: number;
  readonly target: number;
  readonly meetsTarget: boolean;
  readonly incomplete: boolean;
  readonly parametersSnapshot: AttributeResultSnapshot;
}

export interface InsertAttributeResultVersion {
  readonly semesterId: string;
  readonly version: number;
  readonly calculatedBy: string;
  readonly calculatedAt: Date;
  readonly items: readonly NewAttributeResult[];
}

export interface AttributeResultRepository {
  /** Bloquea el semestre (`FOR UPDATE`) hasta el fin de la transacción: serializa los cálculos. */
  lockSemester(semesterId: string): Promise<void>;
  /** Versión vigente del semestre, o 0 si aún no se calculó. */
  findCurrentVersion(semesterId: string): Promise<number>;
  /** Filas de la versión vigente, ordenadas por el orden del AG en el catálogo. */
  listCurrent(semesterId: string): Promise<readonly AttributeResult[]>;
  /**
   * Versión vigente de cada semestre del AG con ese código (une las versiones de catálogo), en
   * orden cronológico ascendente y limitada a los últimos `limit` semestres (HU-063).
   */
  listHistory(attributeCode: string, limit: number): Promise<readonly AttributeHistoryEntry[]>;
  /**
   * Inserta las filas de una versión nueva; cada una referencia (`supersedesId`) la fila del mismo
   * AG en la versión anterior. Nunca actualiza una fila. Una versión repetida lanza
   * `ResultsVersionConflictError`.
   */
  insertVersion(input: InsertAttributeResultVersion): Promise<readonly AttributeResult[]>;
}
