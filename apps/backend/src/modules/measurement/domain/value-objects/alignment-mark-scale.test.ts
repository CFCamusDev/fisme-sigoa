import { describe, expect, it } from 'vitest';
import { InvalidMarkScaleError, MarkScaleInUseError } from '../errors/alignment-errors.js';
import {
  AlignmentMarkScale,
  MARK_LABEL_MAX_LENGTH,
  MARK_SCALE_MAX_LABELS,
} from './alignment-mark-scale.js';

describe('AlignmentMarkScale', () => {
  it('defaults to the single mark X', () => {
    const scale = AlignmentMarkScale.create();

    expect(scale.toLabels()).toEqual(['X']);
    expect(scale.contains('X')).toBe(true);
    expect(scale.contains('I')).toBe(false);
  });

  it('trims labels and rejects duplicates ignoring case', () => {
    const scale = AlignmentMarkScale.create(['  Introduce ', 'Refuerza', 'Domina  ']);

    expect(scale.toLabels()).toEqual(['Introduce', 'Refuerza', 'Domina']);
    expect(() => AlignmentMarkScale.create(['Introduce', 'introduce'])).toThrow(
      InvalidMarkScaleError,
    );
  });

  it('rejects empty, too long and more than six labels', () => {
    expect(() => AlignmentMarkScale.create([])).toThrow(InvalidMarkScaleError);
    expect(() => AlignmentMarkScale.create(['   '])).toThrow(InvalidMarkScaleError);
    expect(() => AlignmentMarkScale.create(['A'.repeat(MARK_LABEL_MAX_LENGTH + 1)])).toThrow(
      InvalidMarkScaleError,
    );
    expect(() => AlignmentMarkScale.create(['A\nB'])).toThrow(InvalidMarkScaleError);

    const sevenLabels = Array.from({ length: MARK_SCALE_MAX_LABELS + 1 }, (_, i) => `M${i + 1}`);
    expect(() => AlignmentMarkScale.create(sevenLabels)).toThrow(InvalidMarkScaleError);
  });

  it('refuses a scale that drops a mark in use', () => {
    const nextScale = AlignmentMarkScale.create(['I', 'R']);

    expect(() => nextScale.assertCovers(['I', 'R'])).not.toThrow();
    expect(() => nextScale.assertCovers(['I', 'D'])).toThrow(MarkScaleInUseError);
  });
});
