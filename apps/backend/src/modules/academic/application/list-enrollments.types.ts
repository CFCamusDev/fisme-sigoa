export interface ListEnrollmentsCommand {
  readonly courseOfferingId: string;
  readonly page: number;
  readonly pageSize: number;
  readonly actorId: string;
}
