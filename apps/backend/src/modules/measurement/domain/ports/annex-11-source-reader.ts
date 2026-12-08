export interface Annex11CourseSource {
  readonly courseName: string;
  readonly cycle: number;
  readonly curriculumNumber: number;
  /** Nulo si el curso del semestre aún no tiene docente asignado. */
  readonly teacherName: string | null;
}

/** Lector de las fuentes que el Anexo 11 muestra fuera de la medición (RF-060, RN-079). */
export interface Annex11SourceReader {
  findCourseSource(courseOfferingId: string): Promise<Annex11CourseSource | null>;
  findAttributeName(attributeId: string): Promise<string | null>;
  /** Meta (%) del AG en el Plan Assessment aprobado del semestre para la medición directa. */
  findApprovedDirectTarget(input: {
    semesterId: string;
    attributeId: string;
  }): Promise<number | null>;
}
