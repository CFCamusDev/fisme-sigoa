export interface InvitationMailItem {
  readonly to: string;
  readonly fullName: string;
  readonly surveyTitle: string;
  readonly token: string;
  readonly tokenHash: string;
  readonly expiresAt: Date;
}

export interface InvitationMailDeliveryResult {
  readonly tokenHash: string;
  readonly sent: boolean;
}

export interface InvitationMailer {
  sendBatch(items: readonly InvitationMailItem[]): Promise<readonly InvitationMailDeliveryResult[]>;
}
