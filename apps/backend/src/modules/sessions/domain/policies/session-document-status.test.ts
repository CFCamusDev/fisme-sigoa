import { describe, expect, it } from 'vitest';
import { aggregateSurveyStatus, pickMinutesStatus } from './session-document-status.js';

describe('aggregateSurveyStatus', () => {
  it('returns null without surveys', () => {
    expect(aggregateSurveyStatus([])).toBeNull();
  });

  it('prefers published over draft over closed', () => {
    expect(aggregateSurveyStatus(['CLOSED', 'DRAFT', 'PUBLISHED'])).toBe('PUBLISHED');
    expect(aggregateSurveyStatus(['CLOSED', 'DRAFT'])).toBe('DRAFT');
    expect(aggregateSurveyStatus(['CLOSED', 'CLOSED'])).toBe('CLOSED');
  });
});

describe('pickMinutesStatus', () => {
  it('returns null without minutes', () => {
    expect(pickMinutesStatus([])).toBeNull();
  });

  it('uses the newest live minutes and ignores voided ones', () => {
    expect(pickMinutesStatus(['DRAFT', 'VOIDED'])).toBe('DRAFT');
    expect(pickMinutesStatus(['VOIDED', 'SIGNED'])).toBe('SIGNED');
  });

  it('returns VOIDED when every minutes is voided', () => {
    expect(pickMinutesStatus(['VOIDED', 'VOIDED'])).toBe('VOIDED');
  });
});
