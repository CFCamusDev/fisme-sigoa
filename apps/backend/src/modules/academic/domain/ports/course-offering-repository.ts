import type { CourseOfferingView } from '../entities/course-offering.js';

export interface CreateCourseOfferingInput {
  readonly id?: string;
  readonly courseId: string;
  readonly semesterId: string;
  readonly semesterCode: string;
  readonly group: string;
  readonly teacherId: string | null;
  readonly actorId: string;
  readonly now: Date;
}

export interface AssignCourseOfferingTeacherInput {
  readonly id: string;
  readonly teacherId: string;
  readonly actorId: string;
  readonly now: Date;
}

export interface ListMyCoursesInput {
  readonly teacherId: string;
  readonly semesterId?: string;
  readonly page: number;
  readonly pageSize: number;
}

export interface ListCourseOfferingsBySemesterInput {
  readonly semesterId: string;
  readonly page: number;
  readonly pageSize: number;
}

export interface ListCourseOfferingsResult {
  readonly items: readonly CourseOfferingView[];
  readonly total: number;
}

export interface CourseOfferingRepository {
  create(input: CreateCourseOfferingInput): Promise<CourseOfferingView>;
  findById(id: string): Promise<CourseOfferingView | null>;
  findByIdForUpdate(id: string): Promise<CourseOfferingView | null>;
  assignTeacher(input: AssignCourseOfferingTeacherInput): Promise<CourseOfferingView>;
  listMine(input: ListMyCoursesInput): Promise<ListCourseOfferingsResult>;
  listBySemester(input: ListCourseOfferingsBySemesterInput): Promise<ListCourseOfferingsResult>;
}
