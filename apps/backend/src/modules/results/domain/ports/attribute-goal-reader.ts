export interface AttributeGoal {
  readonly attributeId: string;
  /** Pesos del Plan Assessment; `null` si el plan no define ambos tipos de medición. */
  readonly weights: { readonly direct: number; readonly indirect: number } | null;
  /** Meta del ítem `DIRECT` del plan; `null` si no existe. */
  readonly target: number | null;
}

export interface AttributeGoalReader {
  /** Pesos y meta del Plan Assessment del semestre en estado `APPROVED` o `CLOSED` (D8). */
  listBySemester(semesterId: string): Promise<readonly AttributeGoal[]>;
}
