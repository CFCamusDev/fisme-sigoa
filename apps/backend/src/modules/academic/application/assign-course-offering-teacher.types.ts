export interface AssignCourseOfferingTeacherCommand {
  readonly actorId: string;
  readonly courseOfferingId: string;
  readonly teacherId: string;
  readonly ip?: string | null;
}
