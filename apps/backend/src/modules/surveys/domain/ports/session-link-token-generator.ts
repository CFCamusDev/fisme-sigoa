export interface GeneratedSessionLinkToken {
  readonly token: string;
  readonly tokenHash: string;
}

export interface SessionLinkTokenGenerator {
  hash(token: string): string;
  generate(): GeneratedSessionLinkToken;
}
