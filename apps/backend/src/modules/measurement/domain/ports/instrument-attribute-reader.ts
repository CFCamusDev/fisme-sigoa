export interface InstrumentCandidateAttribute {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly order: number;
}

export interface InstrumentAttributeReader {
  listCourseAttributes(courseOfferingId: string): Promise<readonly InstrumentCandidateAttribute[]>;
}
