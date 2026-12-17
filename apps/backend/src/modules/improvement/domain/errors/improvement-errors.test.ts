import { describe, expect, it } from 'vitest';
import {
  InvalidImprovementActionTransitionError,
  InvalidImprovementPlanTransitionError,
} from './improvement-errors.js';

describe('improvement transition errors (HU-096, T-096-50)', () => {
  it('uses spanish status names in transition messages', () => {
    expect(new InvalidImprovementPlanTransitionError('DRAFT', 'CLOSED').message).toBe(
      'No se puede cambiar el estado del plan de mejora de Borrador a Cerrado.',
    );
    expect(new InvalidImprovementPlanTransitionError('CLOSED', 'CLOSED').message).toBe(
      'No se puede cambiar el estado del plan de mejora porque ya está Cerrado.',
    );
    expect(new InvalidImprovementActionTransitionError('IDENTIFIED', 'EVALUATED').message).toBe(
      'No se puede cambiar el estado de la acción de mejora de Identificada a Evaluada.',
    );
    expect(new InvalidImprovementActionTransitionError('EVALUATED', 'EVALUATED').message).toBe(
      'No se puede cambiar el estado de la acción de mejora porque ya está Evaluada.',
    );
  });
});
