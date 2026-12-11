import type { EffectiveGrant } from '../policies/onboarding-milestones.js';

export interface OnboardingGrantsReader {
  /** Concesiones efectivas (permiso y alcance) del actor. */
  listGrants(actorId: string): Promise<readonly EffectiveGrant[]>;
}
