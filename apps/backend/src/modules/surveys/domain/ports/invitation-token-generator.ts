export interface GeneratedInvitationToken {
  readonly token: string;
  readonly tokenHash: string;
  readonly expiresAt: Date;
}

export interface InvitationTokenGenerator {
  hash(token: string): string;
  generate(now: Date, ttlDays: number): GeneratedInvitationToken;
}
