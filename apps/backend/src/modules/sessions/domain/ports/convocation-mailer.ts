import type { ConvocationKind } from '../entities/convocation-kind.js';
import type { ConvocationContent } from '../policies/convocation-content.js';

export interface ConvocationMailItem {
  readonly recipientId: string;
  readonly to: string;
  readonly fullName: string;
  readonly kind: ConvocationKind;
  readonly message: string | null;
  readonly content: ConvocationContent;
}

export interface ConvocationMailResult {
  readonly recipientId: string;
  readonly sent: boolean;
}

export interface ConvocationMailer {
  sendBatch(items: readonly ConvocationMailItem[]): Promise<readonly ConvocationMailResult[]>;
}
