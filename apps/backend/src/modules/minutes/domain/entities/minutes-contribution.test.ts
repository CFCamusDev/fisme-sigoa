import { describe, expect, it } from 'vitest';
import { InvalidMinutesDataError } from '../errors/invalid-minutes-data-error.js';
import {
  MAX_CONTRIBUTION_HEADING_LENGTH,
  MAX_CONTRIBUTION_TEXT_LENGTH,
  MinutesContribution,
  type MinutesContributionProps,
} from './minutes-contribution.js';

function props(overrides: Partial<MinutesContributionProps> = {}): MinutesContributionProps {
  return {
    id: 'c-1',
    minutesId: 'm-1',
    kind: 'OPEN_QUESTION',
    code: null,
    heading: '  ¿Qué mejorarías?  ',
    text: '1. Más prácticas',
    order: 1,
    createdBy: 'user-1',
    createdAt: new Date('2026-12-11T10:00:00.000Z'),
    ...overrides,
  };
}

describe('MinutesContribution', () => {
  it('trims the heading when it is created', () => {
    expect(MinutesContribution.create(props()).heading).toBe('¿Qué mejorarías?');
  });

  it('rejects an empty or too long heading', () => {
    expect(() => MinutesContribution.create(props({ heading: '  ' }))).toThrow(
      InvalidMinutesDataError,
    );
    expect(() =>
      MinutesContribution.create(
        props({ heading: 'a'.repeat(MAX_CONTRIBUTION_HEADING_LENGTH + 1) }),
      ),
    ).toThrow(InvalidMinutesDataError);
  });

  it('rejects a text over the limit and accepts one at the limit', () => {
    expect(() =>
      MinutesContribution.create(props({ text: 'a'.repeat(MAX_CONTRIBUTION_TEXT_LENGTH + 1) })),
    ).toThrow(InvalidMinutesDataError);
    expect(
      MinutesContribution.create(props({ text: 'a'.repeat(MAX_CONTRIBUTION_TEXT_LENGTH) })).text,
    ).toHaveLength(MAX_CONTRIBUTION_TEXT_LENGTH);
  });

  it.each([0, -1, 1.5])('rejects the order %s', (order) => {
    expect(() => MinutesContribution.create(props({ order }))).toThrow(InvalidMinutesDataError);
  });
});
