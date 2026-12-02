import type { InvitationTtlProvider } from '../../domain/ports/invitation-ttl-provider.js';

export interface InvitationTtlParameterResolver {
  resolveAt(isoDay: string): Promise<{ readonly TOKEN_DIAS: number }>;
}

export class ParameterInvitationTtlProvider implements InvitationTtlProvider {
  constructor(private readonly resolver: InvitationTtlParameterResolver) {}

  async resolveAt(isoDay: string): Promise<number> {
    const resolved = await this.resolver.resolveAt(isoDay);
    return resolved.TOKEN_DIAS;
  }
}
