export interface CourseOffering {
  readonly id: string;
  readonly courseId: string;
  readonly semesterId: string;
  readonly group: string;
  readonly teacherId: string | null;
  readonly createdBy: string;
  readonly updatedBy: string | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface CourseOfferingCourseSummary {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly cycle: number;
  readonly credits: number;
}

export interface CourseOfferingSemesterSummary {
  readonly id: string;
  readonly code: string;
}

export interface CourseOfferingTeacherSummary {
  readonly id: string;
  readonly fullName: string;
}

export interface CourseOfferingView {
  readonly id: string;
  readonly course: CourseOfferingCourseSummary;
  readonly semester: CourseOfferingSemesterSummary;
  readonly group: string;
  readonly teacher: CourseOfferingTeacherSummary | null;
  readonly updatedAt: Date;
}
