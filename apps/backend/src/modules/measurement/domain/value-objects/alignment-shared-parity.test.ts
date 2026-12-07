import {
  ALIGNMENT_MARK_LABEL_MAX_LENGTH,
  ALIGNMENT_MARK_SCALE_MAX_LABELS,
  ALIGNMENT_MAX_CHANGES_PER_REQUEST,
} from '@sigoa/shared';
import { describe, expect, it } from 'vitest';
import { MAX_ALIGNMENT_CHANGES_PER_REQUEST } from '../policies/plan-alignment-cell-changes.js';
import { MARK_LABEL_MAX_LENGTH, MARK_SCALE_MAX_LABELS } from './alignment-mark-scale.js';

describe('alignment-matrices shared parity', () => {
  it('matches the domain limits', () => {
    expect(ALIGNMENT_MARK_SCALE_MAX_LABELS).toBe(MARK_SCALE_MAX_LABELS);
    expect(ALIGNMENT_MARK_LABEL_MAX_LENGTH).toBe(MARK_LABEL_MAX_LENGTH);
    expect(ALIGNMENT_MAX_CHANGES_PER_REQUEST).toBe(MAX_ALIGNMENT_CHANGES_PER_REQUEST);
  });
});
