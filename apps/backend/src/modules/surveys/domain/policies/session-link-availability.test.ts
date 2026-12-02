import { describe, expect, it } from 'vitest';
import { SessionLinkUnavailableError } from '../errors/session-link-unavailable-error.js';
import { assertSessionLinkServable, isSessionLinkServable } from './session-link-availability.js';

describe('session link availability (HU-037, CA2)', () => {
  const published = { status: 'PUBLISHED' as const };

  it('serves an active link with the matching token of a published survey', () => {
    expect(
      isSessionLinkServable({
        survey: published,
        link: { tokenHash: 'hash-a' },
        presentedTokenHash: 'hash-a',
      }),
    ).toBe(true);
    expect(() =>
      assertSessionLinkServable({
        survey: published,
        link: { tokenHash: 'hash-a' },
        presentedTokenHash: 'hash-a',
      }),
    ).not.toThrow();
  });

  it('reports a deactivated, regenerated or closed link as unavailable', () => {
    const deactivated = { survey: published, link: { tokenHash: null }, presentedTokenHash: 'a' };
    const regenerated = {
      survey: published,
      link: { tokenHash: 'hash-new' },
      presentedTokenHash: 'hash-old',
    };
    const closed = {
      survey: { status: 'CLOSED' as const },
      link: { tokenHash: 'hash-a' },
      presentedTokenHash: 'hash-a',
    };
    const draft = {
      survey: { status: 'DRAFT' as const },
      link: { tokenHash: 'hash-a' },
      presentedTokenHash: 'hash-a',
    };

    for (const input of [deactivated, regenerated, closed, draft]) {
      expect(isSessionLinkServable(input)).toBe(false);
      expect(() => assertSessionLinkServable(input)).toThrow(SessionLinkUnavailableError);
    }
  });

  it('reports an unknown token or a missing survey as unavailable with the same message', () => {
    expect(isSessionLinkServable({ survey: published, link: null, presentedTokenHash: 'x' })).toBe(
      false,
    );
    expect(isSessionLinkServable({ survey: null, link: null, presentedTokenHash: 'x' })).toBe(
      false,
    );
    expect(() =>
      assertSessionLinkServable({ survey: null, link: null, presentedTokenHash: 'x' }),
    ).toThrow('La encuesta no está disponible');
  });
});
