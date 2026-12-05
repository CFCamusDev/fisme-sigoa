export interface InvitationTtlProvider {
  resolveAt(isoDay: string): Promise<number>;
}
