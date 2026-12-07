import type { AlignmentMatrix } from '../entities/alignment-matrix.js';
import type { AlignmentMarkScale } from '../value-objects/alignment-mark-scale.js';

export interface CreateAlignmentMatrixIfAbsentInput {
  readonly studyPlanId: string;
  readonly catalogVersionId: string;
  readonly markScale: AlignmentMarkScale;
  readonly actorId: string;
}

export interface CreateAlignmentMatrixIfAbsentResult {
  readonly matrix: AlignmentMatrix;
  readonly created: boolean;
}

export interface UpdateAlignmentMarkScaleInput {
  readonly id: string;
  readonly markScale: AlignmentMarkScale;
  readonly actorId: string;
}

export interface AlignmentMatrixRepository {
  findById(id: string): Promise<AlignmentMatrix | null>;
  findByIdForUpdate(id: string): Promise<AlignmentMatrix | null>;
  findByPlanAndCatalog(
    studyPlanId: string,
    catalogVersionId: string,
  ): Promise<AlignmentMatrix | null>;
  createIfAbsent(
    input: CreateAlignmentMatrixIfAbsentInput,
  ): Promise<CreateAlignmentMatrixIfAbsentResult>;
  updateMarkScale(input: UpdateAlignmentMarkScaleInput): Promise<AlignmentMatrix>;
}
