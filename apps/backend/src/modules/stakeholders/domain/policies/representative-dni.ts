import { STAKEHOLDER_DNI_PATTERN } from '@sigoa/shared';
import type { StakeholderListType } from '../entities/stakeholder-list-enums.js';
import { InvalidStakeholderListDataError } from '../errors/invalid-stakeholder-list-data-error.js';

export interface AssertRepresentativeDniOptions {
  readonly required: boolean;
}

/**
 * Normaliza y valida el DNI del representante para un miembro de lista.
 * Solo las listas de Empleadores admiten DNI de representante (H4).
 */
export function assertRepresentativeDni(
  listType: StakeholderListType,
  raw: string | null | undefined,
  options: AssertRepresentativeDniOptions,
): string | null {
  const normalized = raw === undefined || raw === null ? '' : raw.trim();

  if (listType !== 'EMPLOYER') {
    if (normalized !== '') {
      const message = 'Solo las listas de Empleadores registran DNI de representante.';
      throw new InvalidStakeholderListDataError(message, [{ path: 'representativeDni', message }]);
    }
    return null;
  }

  if (normalized === '') {
    if (options.required) {
      const message = 'El DNI del representante es obligatorio para instituciones de Empleadores.';
      throw new InvalidStakeholderListDataError(message, [{ path: 'representativeDni', message }]);
    }
    return null;
  }

  if (!STAKEHOLDER_DNI_PATTERN.test(normalized)) {
    const message = 'El DNI del representante debe tener exactamente 8 dígitos.';
    throw new InvalidStakeholderListDataError(message, [{ path: 'representativeDni', message }]);
  }

  return normalized;
}

export function isRepresentativeDniMissing(
  listType: StakeholderListType,
  representativeDni: string | null,
): boolean {
  return listType === 'EMPLOYER' && representativeDni === null;
}

export function maskRepresentativeDni(representativeDni: string | null): string | null {
  if (representativeDni === null) {
    return null;
  }
  return `******${representativeDni.slice(-2)}`;
}
