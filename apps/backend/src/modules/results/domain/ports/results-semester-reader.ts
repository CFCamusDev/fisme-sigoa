export interface ResultsSemester {
  readonly id: string;
  readonly code: string;
  /** Año del semestre (`AAAA` de `AAAA-I` o `AAAA-II`); la medición indirecta es anual. */
  readonly year: number;
  /** D9: los resultados están cerrados cuando la ejecución P622 del semestre está cerrada. */
  readonly closed: boolean;
}

export interface ResultsSemesterReader {
  findByCode(code: string): Promise<ResultsSemester | null>;
}
