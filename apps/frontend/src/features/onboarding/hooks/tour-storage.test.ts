import { afterEach, describe, expect, it, vi } from 'vitest';
import { TOUR_CONTENT_VERSION } from '../content/version';
import { getTourSeenStatus, isTourSkipped, markTourSeen } from '../lib/tour-storage';

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('tour storage', () => {
  it('marks the current version per user and profile', () => {
    markTourSeen('user-a', 'MEMBER');

    expect(localStorage.getItem('sigoa.onboarding.tour-seen.user-a.MEMBER')).toBe(
      String(TOUR_CONTENT_VERSION),
    );
    expect(getTourSeenStatus('user-a', 'MEMBER', true)).toBe('current');
    expect(getTourSeenStatus('user-a', 'TEACHER', false)).toBe('never');
    expect(getTourSeenStatus('user-b', 'MEMBER', true)).toBe('never');
  });

  it('treats the HU-073 key as version 1 for the primary profile only', () => {
    localStorage.setItem('sigoa.onboarding.tour-seen.user-a', '1');

    expect(getTourSeenStatus('user-a', 'READER', true)).toBe('stale');
    expect(getTourSeenStatus('user-a', 'TEACHER', false)).toBe('never');
  });

  it('does not auto-start a stale version and reports it as stale', () => {
    localStorage.setItem(
      'sigoa.onboarding.tour-seen.user-a.PRESIDENT',
      String(TOUR_CONTENT_VERSION - 1),
    );

    expect(getTourSeenStatus('user-a', 'PRESIDENT', true)).toBe('stale');
    markTourSeen('user-a', 'PRESIDENT');
    expect(getTourSeenStatus('user-a', 'PRESIDENT', true)).toBe('current');
  });

  it('keeps a newer stored version as current and ignores corrupt values', () => {
    localStorage.setItem(
      'sigoa.onboarding.tour-seen.user-a.READER',
      String(TOUR_CONTENT_VERSION + 1),
    );
    localStorage.setItem('sigoa.onboarding.tour-seen.user-a.MEMBER', 'abc');

    expect(getTourSeenStatus('user-a', 'READER', true)).toBe('current');
    expect(getTourSeenStatus('user-a', 'MEMBER', true)).toBe('never');
  });

  it('marks the current version before starting, idempotently', () => {
    markTourSeen('user-a', 'ADMINISTRATOR');
    markTourSeen('user-a', 'ADMINISTRATOR');

    expect(localStorage.length).toBe(1);
  });

  it('does not throw when storage is unavailable', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('denied');
    });
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('denied');
    });

    expect(() => markTourSeen('user-a', 'MEMBER')).not.toThrow();
    expect(getTourSeenStatus('user-a', 'MEMBER', true)).toBe('never');
    expect(isTourSkipped()).toBe(false);
  });

  it('honors the skip key', () => {
    expect(isTourSkipped()).toBe(false);

    localStorage.setItem('sigoa.onboarding.skip', '1');

    expect(isTourSkipped()).toBe(true);
  });
});
