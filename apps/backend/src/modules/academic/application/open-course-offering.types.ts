export interface OpenCourseOfferingCommand {
  readonly actorId: string;
  readonly courseId: string;
  readonly semesterId: string;
  readonly group?: string;
  readonly teacherId?: string | null;
  readonly ip?: string | null;
}
