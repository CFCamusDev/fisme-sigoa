import type { Instrument, InstrumentStatus, InstrumentType } from '../entities/instrument.js';

export interface CreateInstrumentInput {
  readonly courseOfferingId: string;
  readonly type: InstrumentType;
  readonly title: string;
  readonly version: number;
  readonly maxScore?: number;
  readonly sourceInstrumentId?: string | null;
  readonly createdBy: string;
}

export interface UpdateInstrumentMaxScoreInput {
  readonly id: string;
  readonly maxScore: number;
  readonly updatedBy: string;
}

export interface TransitionInstrumentStatusInput {
  readonly id: string;
  readonly from: InstrumentStatus;
  readonly to: InstrumentStatus;
  readonly updatedBy: string;
}

export interface InstrumentSummaryRecord {
  readonly id: string;
  readonly type: InstrumentType;
  readonly title: string;
  readonly version: number;
  readonly status: InstrumentStatus;
  readonly maxScore: number;
  readonly exampleCode: string | null;
  readonly criteriaCount: number;
  readonly updatedAt: Date;
}

export interface PaginatedInstrumentSummaries {
  readonly items: readonly InstrumentSummaryRecord[];
  readonly total: number;
}

export interface PendingApprovalInstrumentRecord {
  readonly id: string;
  readonly courseOfferingId: string;
  readonly courseName: string;
  readonly semesterCode: string;
  readonly type: InstrumentType;
  readonly title: string;
  readonly version: number;
  readonly status: InstrumentStatus;
  readonly maxScore: number;
  readonly criteriaCount: number;
  readonly updatedAt: Date;
}

export interface PaginatedPendingApprovalInstruments {
  readonly items: readonly PendingApprovalInstrumentRecord[];
  readonly total: number;
}

export interface InstrumentRepository {
  findById(id: string): Promise<Instrument | null>;
  findByIdForUpdate(id: string): Promise<Instrument | null>;
  findMaxVersion(input: { courseOfferingId: string; title: string }): Promise<number>;
  listByCourseOffering(input: {
    courseOfferingId: string;
    page: number;
    pageSize: number;
  }): Promise<PaginatedInstrumentSummaries>;
  listExamples(input: { page: number; pageSize: number }): Promise<PaginatedInstrumentSummaries>;
  listPendingApproval(input: {
    page: number;
    pageSize: number;
  }): Promise<PaginatedPendingApprovalInstruments>;
  create(input: CreateInstrumentInput): Promise<Instrument>;
  updateMaxScore(input: UpdateInstrumentMaxScoreInput): Promise<Instrument | null>;
  transitionStatus(input: TransitionInstrumentStatusInput): Promise<Instrument | null>;
  listApprovedSiblings(input: {
    courseOfferingId: string;
    title: string;
    excludeId: string;
  }): Promise<readonly Instrument[]>;
}
