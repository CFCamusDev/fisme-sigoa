import { afterEach, describe, expect, it, vi } from 'vitest';
import { isTourSeen, isTourSkipped, markTourSeen } from '../lib/tour-storage';

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('tour storage', () => {
  it('marks and reads the seen flag per user', () => {
    markTourSeen('user-a');

    expect(isTourSeen('user-a')).toBe(true);
    expect(isTourSeen('user-b')).toBe(false);
  });

  it('does not throw when storage is unavailable', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('denied');
    });
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('denied');
    });

    expect(() => markTourSeen('user-a')).not.toThrow();
    expect(isTourSeen('user-a')).toBe(false);
    expect(isTourSkipped()).toBe(false);
  });

  it('honors the skip key', () => {
    expect(isTourSkipped()).toBe(false);

    localStorage.setItem('sigoa.onboarding.skip', '1');

    expect(isTourSkipped()).toBe(true);
  });
});
