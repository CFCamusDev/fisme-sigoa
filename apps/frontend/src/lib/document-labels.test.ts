import { describe, expect, it } from 'vitest';
import { formatActionCodeLabel, formatMinutesNumberLabel } from './document-labels';

describe('document-labels (HU-096, T-096-53)', () => {
  it('prefixes the type before the code', () => {
    expect(formatActionCodeLabel('AM-EPIS-01/2026')).toBe('Acción de mejora AM-EPIS-01/2026');
    expect(formatMinutesNumberLabel('AM-EPIS-01/2026')).toBe('Acta AM-EPIS-01/2026');
  });
});
