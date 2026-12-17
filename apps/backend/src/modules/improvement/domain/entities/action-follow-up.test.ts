import { describe, expect, it } from 'vitest';
import { InvalidActionFollowUpError } from '../errors/improvement-errors.js';
import { ActionFollowUp, type RegisterActionFollowUpInput } from './action-follow-up.js';

const now = new Date('2027-04-20T16:00:00.000Z');

function input(overrides: Partial<RegisterActionFollowUpInput> = {}): RegisterActionFollowUpInput {
  return {
    id: 'follow-up-1',
    actionId: 'action-1',
    progressPercent: 0,
    comment: '  Primer avance ',
    evidences: [{ url: ' https://example.com/a ', description: ' Evidencia ' }],
    createdBy: 'user-1',
    now,
    ...overrides,
  };
}

describe('ActionFollowUp.register (HU-066)', () => {
  it('trims texts and keeps the creation date, accepting 0 and 100 as progress', () => {
    expect(ActionFollowUp.register(input()).toProps()).toEqual({
      id: 'follow-up-1',
      actionId: 'action-1',
      progressPercent: 0,
      comment: 'Primer avance',
      evidences: [{ url: 'https://example.com/a', description: 'Evidencia' }],
      createdBy: 'user-1',
      createdAt: now,
    });
    expect(() => ActionFollowUp.register(input({ progressPercent: 100 }))).not.toThrow();
  });

  it('accepts exactly five evidences and rejects six', () => {
    const evidences = (count: number) =>
      Array.from({ length: count }, (_, index) => ({
        url: `https://example.com/${index}`,
        description: `Evidencia ${index}`,
      }));

    expect(() => ActionFollowUp.register(input({ evidences: evidences(5) }))).not.toThrow();
    expect(() => ActionFollowUp.register(input({ evidences: evidences(6) }))).toThrow(
      InvalidActionFollowUpError,
    );
  });

  it.each([
    ['ftp', 'ftp://example.com/a'],
    ['javascript', 'javascript:alert(1)'],
    ['http', 'http://example.com/a'],
    ['plain text', 'mi evidencia'],
  ])('rejects a %s link', (_label, url) => {
    expect(() =>
      ActionFollowUp.register(input({ evidences: [{ url, description: 'Evidencia' }] })),
    ).toThrow(InvalidActionFollowUpError);
  });
});
