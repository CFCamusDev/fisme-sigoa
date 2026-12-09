import type { AlignmentMarkScale } from '../value-objects/alignment-mark-scale.js';

export interface AlignmentMatrix {
  readonly id: string;
  readonly studyPlanId: string;
  readonly catalogVersionId: string;
  readonly markScale: AlignmentMarkScale;
  readonly createdBy: string;
  readonly updatedBy: string | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}
