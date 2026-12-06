import type { CourseImportMode } from '@sigoa/shared';

export interface ImportCoursesCommand {
  readonly studyPlanId: string;
  readonly mode: CourseImportMode;
  readonly buffer: Buffer;
  readonly actorId: string;
  readonly ip?: string | null;
}
