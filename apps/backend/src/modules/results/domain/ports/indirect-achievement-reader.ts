export interface IndirectAttributeSource {
  readonly attributeId: string;
  /** Σ respuestas en niveles que cuentan como logro (`countsAsAchievement`, RN-085). */
  readonly achieved: number;
  /** Σ respuestas del ítem AG. */
  readonly answered: number;
  readonly surveysConsidered: number;
}

export interface IndirectAchievementReader {
  /** Fuente del logro indirecto por AG de las encuestas cerradas P623 del año del semestre (D6). */
  listBySemester(input: {
    semesterId: string;
    year: number;
  }): Promise<readonly IndirectAttributeSource[]>;
}
