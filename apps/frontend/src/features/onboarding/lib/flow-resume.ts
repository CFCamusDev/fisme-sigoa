const KEY = 'sigoa.onboarding.flow-resume';

export interface FlowResumeState {
  readonly userId: string;
  readonly flowId: string;
  /** Paso desde el que se busca el primero cuya pantalla coincide con la ruta nueva. */
  readonly index: number;
}

/** Guarda dónde seguir el recorrido tras navegar con «Ir a …» (una pestaña, un solo uso). */
export function saveFlowResume(state: FlowResumeState): void {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    // Sin almacenamiento disponible el recorrido simplemente no continúa solo.
  }
}

function isState(value: unknown): value is FlowResumeState {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate['userId'] === 'string' &&
    typeof candidate['flowId'] === 'string' &&
    typeof candidate['index'] === 'number' &&
    Number.isInteger(candidate['index']) &&
    candidate['index'] >= 0
  );
}

/**
 * Lee y borra el estado en la misma función síncrona (un solo uso, también bajo StrictMode). El
 * estado de otro usuario, o inválido, se descarta y devuelve `null`.
 */
export function consumeFlowResume(userId: string): FlowResumeState | null {
  try {
    const raw = sessionStorage.getItem(KEY);
    if (raw === null) {
      return null;
    }
    sessionStorage.removeItem(KEY);
    const parsed: unknown = JSON.parse(raw);
    return isState(parsed) && parsed.userId === userId ? parsed : null;
  } catch {
    return null;
  }
}

export function clearFlowResumeForTests(): void {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    // Nada que limpiar.
  }
}
