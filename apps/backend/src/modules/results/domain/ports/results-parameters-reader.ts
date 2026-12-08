export interface ResultsParametersReader {
  /** Valores vigentes de todos los parámetros del semestre (RN-005). */
  resolveAll(semesterCode: string): Promise<Readonly<Record<string, number>>>;
}
