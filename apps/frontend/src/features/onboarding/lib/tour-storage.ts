const SEEN_PREFIX = 'sigoa.onboarding.tour-seen.';
const SKIP_KEY = 'sigoa.onboarding.skip';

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

export function isTourSeen(userId: string): boolean {
  return safeGet(`${SEEN_PREFIX}${userId}`) === '1';
}

export function markTourSeen(userId: string): void {
  try {
    localStorage.setItem(`${SEEN_PREFIX}${userId}`, '1');
  } catch {
    // Modo privado o storage deshabilitado: el tour podría repetirse, sin romper la UI.
  }
}
