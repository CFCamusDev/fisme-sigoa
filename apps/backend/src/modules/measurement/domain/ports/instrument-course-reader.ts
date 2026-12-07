export interface InstrumentCourseOfferingInfo {
  readonly id: string;
  readonly courseId: string;
  readonly courseName: string;
  readonly semesterId: string;
  readonly semesterCode: string;
  readonly teacherId: string | null;
}

export interface InstrumentCourseReader {
  findCourseOffering(id: string): Promise<InstrumentCourseOfferingInfo | null>;
}
