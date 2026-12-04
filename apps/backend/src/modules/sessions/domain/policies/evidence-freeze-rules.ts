export type EvidenceMinutesLinkStatus = 'DRAFT' | 'IN_REVIEW' | 'SIGNED' | 'VOIDED';

export interface EvidenceMinutesLink {
  readonly minutesStatus: EvidenceMinutesLinkStatus;
}

const FROZEN_MINUTES_STATUSES = new Set<EvidenceMinutesLinkStatus>(['IN_REVIEW', 'SIGNED']);

/**
 * Determina si una evidencia está congelada por formar parte de un acta en revisión o firmada
 * (HU-093, CA2, RN-007). Un acta anulada (`VOIDED`) libera la evidencia.
 */
export function isEvidenceFrozen(links: readonly EvidenceMinutesLink[]): boolean {
  return links.some((link) => FROZEN_MINUTES_STATUSES.has(link.minutesStatus));
}
