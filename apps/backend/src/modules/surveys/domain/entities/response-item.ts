export interface ResponseItem {
  readonly id: string;
  readonly responseId: string;
  readonly questionId: string;
  readonly scaleLevelId: string | null;
  readonly value: number | null;
  readonly openText: string | null;
  readonly createdAt: Date;
}
