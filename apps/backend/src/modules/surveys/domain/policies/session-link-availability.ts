import type { SurveySessionLink } from '../entities/survey-session-link.js';
import type { SurveyStatus } from '../entities/survey.js';
import { SessionLinkUnavailableError } from '../errors/session-link-unavailable-error.js';

export interface SessionLinkAvailabilityInput {
  readonly survey: { readonly status: SurveyStatus } | null;
  readonly link: Pick<SurveySessionLink, 'tokenHash'> | null;
  /** SHA-256 hash of the token presented in the opened URL. */
  readonly presentedTokenHash: string;
}

/**
 * The session link serves only when its active token matches the presented one and the
 * survey is still PUBLISHED (HU-037 CA2, RS-033 enabling rule).
 */
export function isSessionLinkServable(input: SessionLinkAvailabilityInput): boolean {
  const { survey, link, presentedTokenHash } = input;
  if (!survey || survey.status !== 'PUBLISHED') {
    return false;
  }
  if (!link || link.tokenHash === null) {
    return false;
  }
  return link.tokenHash === presentedTokenHash;
}

export function assertSessionLinkServable(input: SessionLinkAvailabilityInput): void {
  if (!isSessionLinkServable(input)) {
    throw new SessionLinkUnavailableError();
  }
}
