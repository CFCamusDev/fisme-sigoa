export interface ResultsAttribute {
  readonly id: string;
  readonly code: string;
  readonly name: string;
}

export interface ResultsAttributeReader {
  findById(attributeId: string): Promise<ResultsAttribute | null>;
}
