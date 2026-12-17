const PREFIX = 'sigoa.onboarding.first-steps';

function read(key: string): boolean {
  try {
    return window.localStorage.getItem(key) === '1';
  } catch {
    return false;
  }
}

function write(key: string, value: boolean): void {
  try {
    if (value) {
      window.localStorage.setItem(key, '1');
    } else {
      window.localStorage.removeItem(key);
    }
  } catch {
    // Sin almacenamiento disponible: la preferencia solo vive en esta sesión.
  }
}

/** Preferencias locales de la tarjeta «Primeros pasos» (idempotentes; por usuario). */
export const firstStepsStorage = {
  isHidden: (userId: string): boolean => read(`${PREFIX}.hidden.${userId}`),
  setHidden: (userId: string, hidden: boolean): void => write(`${PREFIX}.hidden.${userId}`, hidden),
  isCollapsed: (userId: string): boolean => read(`${PREFIX}.collapsed.${userId}`),
  setCollapsed: (userId: string, collapsed: boolean): void =>
    write(`${PREFIX}.collapsed.${userId}`, collapsed),
};
