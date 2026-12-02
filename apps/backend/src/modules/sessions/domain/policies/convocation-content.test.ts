import { describe, expect, it } from 'vitest';
import {
  ConvocationSessionInPastError,
  ConvocationWithoutListError,
  ConvocationWithoutRecipientsError,
} from '../errors/index.js';
import {
  assertConvocable,
  buildConvocationContent,
  detectSessionChange,
  sessionStartsAt,
} from './convocation-content.js';

const NOW = new Date('2026-12-02T15:00:00.000Z');

describe('buildConvocationContent', () => {
  it('in-person content has no links', () => {
    const content = buildConvocationContent({
      sessionDate: '2026-12-10',
      startTime: '10:00',
      modality: 'IN_PERSON',
      meetingUrl: 'https://meet.example.com/x',
    });
    expect(content.meetingUrl).toBeNull();
  });

  it('virtual content includes the meeting link', () => {
    const content = buildConvocationContent({
      sessionDate: '2026-12-10',
      startTime: '10:00',
      modality: 'VIRTUAL',
      meetingUrl: 'https://meet.example.com/x',
    });
    expect(content.meetingUrl).toBe('https://meet.example.com/x');
  });

  it('hybrid never includes the recording url', () => {
    const session = {
      sessionDate: '2026-12-10',
      startTime: '10:00',
      modality: 'HYBRID' as const,
      meetingUrl: 'https://meet.example.com/x',
      recordingUrl: 'https://rec.example.com/secret',
    };
    const content = buildConvocationContent(session);
    expect(content.meetingUrl).toBe('https://meet.example.com/x');
    expect(JSON.stringify(content)).not.toContain('rec.example.com');
    expect(Object.keys(content)).not.toContain('recordingUrl');
  });
});

describe('assertConvocable', () => {
  const base = {
    listId: 'list-1',
    eligibleWithEmailCount: 28,
    sessionDate: '2026-12-10',
    startTime: '10:00',
    now: NOW,
  };

  it('accepts a session with list, recipients with email and a future date', () => {
    expect(() => assertConvocable(base)).not.toThrow();
  });

  it('rejects session without list', () => {
    expect(() => assertConvocable({ ...base, listId: null })).toThrow(ConvocationWithoutListError);
  });

  it('rejects session without recipients with email', () => {
    expect(() => assertConvocable({ ...base, eligibleWithEmailCount: 0 })).toThrow(
      ConvocationWithoutRecipientsError,
    );
  });

  it('rejects session in the past', () => {
    expect(() => assertConvocable({ ...base, sessionDate: '2026-11-01' })).toThrow(
      ConvocationSessionInPastError,
    );
  });

  it('interprets the start time in Lima: one minute before is allowed, the exact start is not', () => {
    const start = sessionStartsAt('2026-12-10', '10:00');
    expect(start.toISOString()).toBe('2026-12-10T15:00:00.000Z');
    expect(() =>
      assertConvocable({ ...base, now: new Date(start.getTime() - 60_000) }),
    ).not.toThrow();
    expect(() => assertConvocable({ ...base, now: start })).toThrow(ConvocationSessionInPastError);
  });
});

describe('detectSessionChange', () => {
  const snapshot = {
    sessionDate: '2026-12-10',
    startTime: '10:00',
    modality: 'VIRTUAL' as const,
    meetingUrl: 'https://meet.example.com/x',
  };

  it('returns no changes when the session is the same', () => {
    expect(detectSessionChange(snapshot, snapshot)).toEqual([]);
  });

  it('detects date, time, modality or link change', () => {
    expect(detectSessionChange(snapshot, { ...snapshot, sessionDate: '2026-12-11' })).toEqual([
      'sessionDate',
    ]);
    expect(detectSessionChange(snapshot, { ...snapshot, startTime: '11:00' })).toEqual([
      'startTime',
    ]);
    expect(
      detectSessionChange(snapshot, { ...snapshot, meetingUrl: 'https://z.example.com/y' }),
    ).toEqual(['meetingUrl']);
    expect(
      detectSessionChange(snapshot, { ...snapshot, modality: 'IN_PERSON', meetingUrl: null }),
    ).toEqual(['modality', 'meetingUrl']);
  });

  it('ignores the recording url', () => {
    expect(
      detectSessionChange(snapshot, {
        ...snapshot,
        recordingUrl: 'https://rec.example.com/new',
      } as typeof snapshot),
    ).toEqual([]);
  });
});
