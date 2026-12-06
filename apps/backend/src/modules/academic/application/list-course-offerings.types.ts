export interface ListCourseOfferingsCommand {
  readonly actorId: string;
  readonly semesterId: string;
  readonly page: number;
  readonly pageSize: number;
}
