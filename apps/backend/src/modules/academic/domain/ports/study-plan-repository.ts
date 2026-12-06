import type { StudyPlan } from '../entities/study-plan.js';
import type { StudyPlanStatus } from '../entities/study-plan-status.js';

export interface ListStudyPlansPageInput {
  readonly programId: string;
  readonly page: number;
  readonly pageSize: number;
}

export interface ListStudyPlansPageResult {
  readonly items: readonly StudyPlan[];
  readonly total: number;
}

export interface CreateStudyPlanInput {
  readonly id?: string;
  readonly programId: string;
  readonly curriculumNumber: number;
  readonly version: number;
  readonly status: StudyPlanStatus;
  readonly actorId: string;
  readonly now: Date;
}

export interface SetStudyPlanStatusInput {
  readonly id: string;
  readonly status: StudyPlanStatus;
  readonly actorId: string;
  readonly now: Date;
}

export interface StudyPlanRepository {
  lockProgram(programId: string): Promise<void>;
  listByProgram(programId: string): Promise<readonly StudyPlan[]>;
  findById(id: string): Promise<StudyPlan | null>;
  findByIdForUpdate(id: string): Promise<StudyPlan | null>;
  findCurrent(programId: string): Promise<StudyPlan | null>;
  listPage(input: ListStudyPlansPageInput): Promise<ListStudyPlansPageResult>;
  create(input: CreateStudyPlanInput): Promise<StudyPlan>;
  setStatus(input: SetStudyPlanStatusInput): Promise<StudyPlan>;
}
