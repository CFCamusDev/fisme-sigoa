import type { Course } from '../entities/course.js';

export interface ListCoursesPageInput {
  readonly studyPlanId: string;
  readonly page: number;
  readonly pageSize: number;
}

export interface ListCoursesPageResult {
  readonly items: readonly Course[];
  readonly total: number;
}

export interface CreateCourseInput {
  readonly id?: string;
  readonly studyPlanId: string;
  readonly cycle: number;
  readonly code: string;
  readonly name: string;
  readonly credits: number;
  readonly actorId: string;
  readonly now: Date;
}

export interface CourseRepository {
  findById(id: string): Promise<Course | null>;
  listByPlan(studyPlanId: string): Promise<readonly Course[]>;
  listPage(input: ListCoursesPageInput): Promise<ListCoursesPageResult>;
  create(input: CreateCourseInput): Promise<Course>;
  createMany(inputs: readonly CreateCourseInput[]): Promise<readonly Course[]>;
}
