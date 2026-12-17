import { describe, expect, it } from 'vitest';
import { STATUS_LABELS_ES, statusLabelEs } from './status-labels.js';

describe('status-labels (HU-096, T-096-50)', () => {
  it('translates known statuses into spanish', () => {
    expect(statusLabelEs('CLOSED')).toBe('Cerrado');
    expect(statusLabelEs('IDENTIFIED')).toBe('Identificada');
    expect(statusLabelEs('IN_FOLLOW_UP')).toBe('En seguimiento');
    expect(statusLabelEs('DRAFT')).toBe('Borrador');
    expect(Object.keys(STATUS_LABELS_ES).length).toBeGreaterThanOrEqual(30);
  });

  it('returns the raw value when a status is unknown', () => {
    expect(statusLabelEs('UNKNOWN_STATE')).toBe('UNKNOWN_STATE');
  });
});
