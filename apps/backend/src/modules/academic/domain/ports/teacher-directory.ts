export interface AssignableTeacher {
  readonly id: string;
  readonly fullName: string;
}

export interface ListAssignableTeachersInput {
  readonly page: number;
  readonly pageSize: number;
}

export interface ListAssignableTeachersResult {
  readonly items: readonly AssignableTeacher[];
  readonly total: number;
}

export interface TeacherDirectory {
  isAssignable(userId: string): Promise<boolean>;
  listAssignable(input: ListAssignableTeachersInput): Promise<ListAssignableTeachersResult>;
}
