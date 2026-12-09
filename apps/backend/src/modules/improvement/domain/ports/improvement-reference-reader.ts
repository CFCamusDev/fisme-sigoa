export interface ImprovementReferenceReader {
  /** Subconjunto de `ids` que son AG del programa (cualquier versión del catálogo). */
  findAttributeIds(programId: string, ids: readonly string[]): Promise<string[]>;

  /** Subconjunto de `ids` que son OE del programa (cualquier versión del catálogo). */
  findObjectiveIds(programId: string, ids: readonly string[]): Promise<string[]>;

  /** `true` si el miembro pertenece al Comité de Calidad del programa vigente en la fecha `on`. */
  isResponsibleInForce(programId: string, memberId: string, on: Date): Promise<boolean>;
}
