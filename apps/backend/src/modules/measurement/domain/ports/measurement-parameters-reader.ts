export interface MeasurementParametersReader {
  /** Valores vigentes de todos los parámetros para el semestre (RN-005, RS-054). */
  resolveAll(semesterCode: string): Promise<Readonly<Record<string, number>>>;
}
