import type { EnrollmentStatus, EnrollmentView } from '../entities/enrollment.js';

export interface CreateEnrollmentInput {
  readonly id?: string;
  readonly courseOfferingId: string;
  readonly studentId: string;
  readonly status?: EnrollmentStatus;
  readonly actorId: string;
  readonly now: Date;
}

export interface UpdateEnrollmentStatusInput {
  readonly id: string;
  readonly status: EnrollmentStatus;
  readonly actorId: string;
  readonly now: Date;
}

export interface ListEnrollmentsByOfferingInput {
  readonly courseOfferingId: string;
  readonly page: number;
  readonly pageSize: number;
}

export interface ListEnrollmentsByOfferingResult {
  readonly items: readonly EnrollmentView[];
  readonly total: number;
}

export interface EnrollmentRepository {
  findByIdForUpdate(id: string): Promise<EnrollmentView | null>;
  listStudentIdsByOffering(courseOfferingId: string): Promise<readonly string[]>;
  createMany(inputs: readonly CreateEnrollmentInput[]): Promise<number>;
  create(input: CreateEnrollmentInput): Promise<EnrollmentView>;
  updateStatus(input: UpdateEnrollmentStatusInput): Promise<EnrollmentView>;
  listByOffering(input: ListEnrollmentsByOfferingInput): Promise<ListEnrollmentsByOfferingResult>;
}
