import { TOUR_CONTENT_VERSION } from '../content/version';
import type { TourProfile } from '../content/types';

const SEEN_PREFIX = 'sigoa.onboarding.tour-seen.';
const SKIP_KEY = 'sigoa.onboarding.skip';

export type TourSeenStatus = 'never' | 'stale' | 'current';

function safeGet(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

/** Indica si el tour automático está desactivado (usado por las pruebas E2E). */
export function isTourSkipped(): boolean {
  return safeGet(SKIP_KEY) === '1';
}

function parseVersion(raw: string | null): number | null {
  if (raw === null) {
    return null;
  }
  const version = Number(raw);
  return Number.isInteger(version) && version >= 1 ? version : null;
}

/**
 * Qué versión del tour vio el usuario con ese perfil: `never` (ninguna), `stale` (una anterior a la
 * vigente) o `current`. La clave sin perfil de HU-073 cuenta como versión 1 solo para el perfil
 * principal (`isPrimary`).
 */
export function getTourSeenStatus(
  userId: string,
  profile: TourProfile,
  isPrimary: boolean,
): TourSeenStatus {
  const stored = parseVersion(safeGet(`${SEEN_PREFIX}${userId}.${profile}`));
  const legacy = isPrimary ? parseVersion(safeGet(`${SEEN_PREFIX}${userId}`)) : null;
  const seen = Math.max(stored ?? 0, legacy ?? 0);
  if (seen === 0) {
    return 'never';
  }
  return seen >= TOUR_CONTENT_VERSION ? 'current' : 'stale';
}

/** Guarda la versión vigente como vista. Es idempotente: repetirla no cambia nada. */
export function markTourSeen(userId: string, profile: TourProfile): void {
  try {
    localStorage.setItem(`${SEEN_PREFIX}${userId}.${profile}`, String(TOUR_CONTENT_VERSION));
  } catch {
    // Modo privado o storage deshabilitado: el tour podría repetirse, sin romper la UI.
  }
}
