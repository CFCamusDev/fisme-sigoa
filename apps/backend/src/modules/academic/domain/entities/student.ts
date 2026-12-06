export interface Student {
  readonly id: string;
  readonly code: string;
  readonly fullName: string;
  readonly dni: string | null;
  readonly email: string | null;
  readonly createdBy: string;
  readonly updatedBy: string | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface StudentSummary {
  readonly id: string;
  readonly code: string;
  readonly fullName: string;
}
