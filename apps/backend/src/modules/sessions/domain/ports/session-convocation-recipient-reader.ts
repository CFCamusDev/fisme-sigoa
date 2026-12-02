export interface ConvocationRecipientCandidate {
  readonly listMemberId: string;
  readonly fullName: string;
  /** `null` cuando la persona no tiene correo («Sin correo»). */
  readonly email: string | null;
}

export interface SessionConvocationRecipientReader {
  /** Personas activas de la lista Anexo 3 de la sesión, con o sin correo. */
  listEligible(sessionId: string): Promise<readonly ConvocationRecipientCandidate[]>;
}
