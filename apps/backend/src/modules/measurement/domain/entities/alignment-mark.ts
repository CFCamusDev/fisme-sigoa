export interface AlignmentMark {
  readonly id: string;
  readonly matrixId: string;
  readonly courseId: string;
  readonly attributeId: string;
  readonly mark: string;
  readonly createdBy: string;
  readonly updatedBy: string | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}
